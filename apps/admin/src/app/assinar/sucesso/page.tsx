import Link from "next/link";
import { prisma } from "@/lib/db";
import { getStripe } from "@/lib/stripe";
import { formatarDia } from "@/lib/assinaturas";
import { registrarErro } from "@/lib/log";

export const dynamic = "force-dynamic";
export const metadata = { title: "Assinatura recebida" };

export default async function SucessoPage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { session_id } = await searchParams;
  let nome: string | null = null;
  let plano: string | null = null;
  let trialFim: Date | null = null;
  let confirmado = false;

  if (session_id && /^cs_[A-Za-z0-9_]+$/.test(session_id)) {
    try {
      const stripe = await getStripe();
      const s = await stripe.checkout.sessions.retrieve(session_id, { expand: ["subscription"] });
      confirmado = s.status === "complete";
      if (confirmado) {
        const client = s.client_reference_id ? await prisma.client.findUnique({ where: { id: s.client_reference_id } }) : null;
        nome = client?.contato.split(" ")[0] ?? null;
        const p = s.metadata?.planId ? await prisma.plan.findUnique({ where: { id: s.metadata.planId } }) : null;
        plano = p?.nome ?? null;
        const sub = typeof s.subscription === "object" && s.subscription ? s.subscription : null;
        trialFim = sub?.trial_end ? new Date(sub.trial_end * 1000) : null;
      }
    } catch (e) {
      registrarErro("[assinar/sucesso] não foi possível ler a sessão:", e);
    }
  }

  if (!confirmado) {
    return (
      <div className="cartao max-w-xl space-y-3">
        <h1 className="text-2xl">Não encontramos o seu pagamento</h1>
        <p className="text-sm text-espresso/80">Se você acabou de assinar, aguarde um minuto e confira o seu e-mail. Se o problema continuar, fale com a gente em contato@panduno.com.br.</p>
        <Link href="/assinar" className="btn-sec">Voltar aos planos</Link>
      </div>
    );
  }
  return (
    <div className="cartao max-w-xl space-y-3 border-t-4 border-t-salvia">
      <h1 className="text-2xl">{nome ? `Tudo certo, ${nome}!` : "Tudo certo!"}</h1>
      <p>
        Recebemos a sua assinatura{plano ? ` do plano ${plano}` : ""}.
        {trialFim ? ` Seu teste grátis vai até ${formatarDia(trialFim)}; a primeira cobrança só acontece depois dessa data.` : ""}
      </p>
      <p className="text-sm text-espresso/80">
        A liberação do acesso é automática e leva poucos instantes. Nossa equipe vai te chamar no WhatsApp para os primeiros passos.
      </p>
    </div>
  );
}
