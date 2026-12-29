import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { codigoOrigem } from "@/lib/origem";
import { limitar } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

const PADRAO =
  "https://panduno.com.br,https://www.panduno.com.br,https://preview.panduno.center";

function origensPermitidas() {
  return (process.env.LEADS_ALLOWED_ORIGINS ?? PADRAO)
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
}

function cors(req: NextRequest): Record<string, string> {
  const origin = req.headers.get("origin");
  const h: Record<string, string> = { Vary: "Origin" };
  if (origin && origensPermitidas().includes(origin)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Access-Control-Max-Age"] = "86400";
  }
  return h;
}

const schema = z.object({
  nome: z.string().trim().min(2).max(120),
  // As ferramentas grátis do site não pedem o restaurante: fica vazio. O checklist pede no próprio formulário.
  restaurante: z.string().trim().min(2).max(120).or(z.literal("")).default(""),
  whatsapp: z
    .string()
    .max(40)
    .transform((v) => v.replace(/\D/g, ""))
    .pipe(z.string().min(10).max(11)),
  interesse: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => v || null),
  utm_source: codigoOrigem,
  utm_medium: codigoOrigem,
  utm_campaign: codigoOrigem,
  utm_content: codigoOrigem,
  website: z.string().optional(),
});

export function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: cors(req) });
}

export async function POST(req: NextRequest) {
  const headers = cors(req);
  const origin = req.headers.get("origin");
  // Navegadores sempre mandam Origin no POST cross-origin; bloqueia quem não é da lista.
  if (origin && !headers["Access-Control-Allow-Origin"]) {
    return NextResponse.json({ ok: false, erro: "origem não permitida" }, { status: 403, headers });
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  if (!limitar(ip ?? "desconhecido")) {
    return NextResponse.json({ ok: false, erro: "muitas tentativas" }, { status: 429, headers });
  }

  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ ok: false, erro: "json inválido" }, { status: 400, headers });
  }

  const r = schema.safeParse(corpo);
  if (!r.success) {
    return NextResponse.json({ ok: false, erro: "dados inválidos" }, { status: 400, headers });
  }
  // Honeypot: robô preenche; finge sucesso e não grava.
  if (r.data.website) return NextResponse.json({ ok: true }, { headers });

  // Cadastro repetido vira outra linha, cada uma com a sua origem: a primeira nunca é alterada.
  await prisma.lead.create({
    data: {
      nome: r.data.nome,
      restaurante: r.data.restaurante,
      whatsapp: r.data.whatsapp,
      interesse: r.data.interesse,
      utmSource: r.data.utm_source,
      utmMedium: r.data.utm_medium,
      utmCampaign: r.data.utm_campaign,
      utmContent: r.data.utm_content,
      ip,
      userAgent: req.headers.get("user-agent")?.slice(0, 500) ?? null,
    },
  });
  return NextResponse.json({ ok: true }, { headers });
}
