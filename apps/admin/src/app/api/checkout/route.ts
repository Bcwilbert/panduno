import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { documentoValido } from "@/lib/documentos";
import { limitar } from "@/lib/ratelimit";
import { getStripe, StripeNaoConfigurada, urlBase } from "@/lib/stripe";
import { registrarErro } from "@/lib/log";

export const dynamic = "force-dynamic";

const schema = z.object({
  planoId: z.string().min(1).max(60),
  nome: z.string().trim().min(2).max(120),
  email: z.email().max(160).transform((v) => v.trim().toLowerCase()),
  whatsapp: z
    .string()
    .max(40)
    .transform((v) => v.replace(/\D/g, ""))
    .pipe(z.string().min(10).max(11)),
  restaurante: z.string().trim().min(2).max(120),
  cnpj: z
    .string()
    .max(30)
    .optional()
    .transform((v) => (v ?? "").replace(/\D/g, ""))
    // CPF (11) ou CNPJ (14), com dígito verificador; vazio vale (opcional).
    .refine(documentoValido, "CPF ou CNPJ inválido."),
  website: z.string().optional(),
});

const erro = (mensagem: string, status: number) => NextResponse.json({ ok: false, erro: mensagem }, { status });

function sufixoAleatorio() {
  const letras = "abcdefghijklmnopqrstuvwxyz";
  return Array.from({ length: 8 }, () => letras[Math.floor(Math.random() * letras.length)]).join("");
}

export async function POST(req: NextRequest) {
  // Só o próprio site chama esta rota.
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(urlBase()).origin) return erro("origem não permitida", 403);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "desconhecido";
  if (!limitar(`checkout:${ip}`)) return erro("Muitas tentativas. Aguarde alguns minutos e tente de novo.", 429);

  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return erro("json inválido", 400);
  }
  const r = schema.safeParse(corpo);
  if (!r.success) return erro("Confira os dados informados.", 400);
  const d = r.data;
  // Honeypot: robô preenche; finge que deu certo.
  if (d.website) return NextResponse.json({ ok: true, url: `${urlBase()}/assinar` });

  const plano = await prisma.plan.findFirst({ where: { id: d.planoId, ativo: true, stripePriceId: { not: null } } });
  if (!plano?.stripePriceId) return erro("Este plano não está disponível.", 400);

  let client = await prisma.client.findUnique({ where: { email: d.email } });
  if (client?.acessoLiberado) {
    return erro("Este e-mail já tem uma assinatura ativa. Fale com a gente pelo WhatsApp para alterá-la.", 409);
  }
  if (!client) {
    const lead = await prisma.lead.findFirst({ where: { whatsapp: d.whatsapp }, orderBy: { createdAt: "desc" }, select: { id: true } });
    client = await prisma.client.create({
      data: {
        nome: d.restaurante,
        contato: d.nome,
        email: d.email,
        whatsapp: d.whatsapp,
        cnpj: d.cnpj || null,
        leadId: lead?.id ?? null,
      },
    });
  } else if (!client.cnpj && d.cnpj) {
    // Cliente que já existe não tem os dados sobrescritos por quem preenche o formulário público.
    client = await prisma.client.update({ where: { id: client.id }, data: { cnpj: d.cnpj } });
  }

  let stripe;
  try {
    stripe = await getStripe();
  } catch (e) {
    if (e instanceof StripeNaoConfigurada) return erro("Os pagamentos estão indisponíveis no momento.", 503);
    throw e;
  }

  try {
    let customerId = client.stripeCustomerId;
    if (!customerId) {
      const c = await stripe.customers.create(
        { email: d.email, name: client.nome, phone: d.whatsapp, metadata: { clientId: client.id } },
        { idempotencyKey: `cliente-${client.id}` },
      );
      customerId = c.id;
      await prisma.client.update({ where: { id: client.id }, data: { stripeCustomerId: customerId } });
    }

    const metadata = { planId: plano.id, clientId: client.id, fidelidadeMeses: String(plano.fidelidadeMeses) };
    const base = urlBase();
    const sessao = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: client.id,
      line_items: [{ price: plano.stripePriceId, quantity: 1 }],
      // Cartão sempre coletado, inclusive durante o teste grátis.
      payment_method_collection: "always",
      subscription_data: {
        billing_mode: { type: "flexible" },
        ...(plano.trialDias > 0 ? { trial_period_days: plano.trialDias } : {}),
        metadata,
      },
      metadata,
      locale: "pt-BR",
      // O cliente lê a fidelidade na própria tela de pagamento, junto do botão.
      ...(plano.fidelidadeMeses > 0
        ? {
            custom_text: {
              submit: {
                message: `Plano ${plano.nome}: cobrança mensal com fidelidade de ${plano.fidelidadeMeses} meses${plano.trialDias > 0 ? `, contados depois dos ${plano.trialDias} dias grátis` : ""}.`,
              },
            },
          }
        : {}),
      integration_identifier: `panduno-assinar-${sufixoAleatorio()}`,
      success_url: `${base}/assinar/sucesso?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/assinar?plano=${encodeURIComponent(plano.slug)}`,
    });
    if (!sessao.url) throw new Error("A Stripe não devolveu a URL do checkout.");
    return NextResponse.json({ ok: true, url: sessao.url });
  } catch (e) {
    registrarErro("[checkout] falha ao criar sessão:", e);
    return erro("Não foi possível iniciar o pagamento. Tente novamente em instantes.", 502);
  }
}
