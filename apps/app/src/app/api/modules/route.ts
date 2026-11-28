import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSessao } from "@/lib/sessao";
import { resolverContexto } from "@/lib/contexto";
import { COOKIE_LOJA } from "@/lib/loja";
import { modulosDaLoja } from "@/lib/loja/assinatura";

export const dynamic = "force-dynamic";

// Módulos liberados para a loja ativa (teste ou pago), com validade. Qualquer membro da loja pode consultar.
export async function GET() {
  const sessao = await getSessao();
  if (!sessao) return NextResponse.json({ erro: "não autenticado" }, { status: 401 });
  const r = await resolverContexto(sessao, (await cookies()).get(COOKIE_LOJA)?.value ?? null);
  if (r.tipo !== "ok") return NextResponse.json({ erro: "sem loja ativa" }, { status: 409 });
  return NextResponse.json({ modulos: await modulosDaLoja(r.ctx) });
}
