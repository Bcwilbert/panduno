import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSessao } from "@/lib/sessao";
import { resolverContexto, lojasDaPessoa } from "@/lib/contexto";
import { COOKIE_LOJA } from "@/lib/loja";
import { pode, menuPara, type Acao } from "@/lib/permissoes";

export const dynamic = "force-dynamic";

const ACOES: Acao[] = ["assinatura.ver", "assinatura.gerir", "pessoas.ver", "pessoas.convidar", "setores.criar", "equipamentos.ver", "checklist.executar"];

// Quem sou, em qual loja estou, com qual papel e o que posso fazer. Só devolve o que o vínculo permite.
export async function GET() {
  const sessao = await getSessao();
  if (!sessao) return NextResponse.json({ erro: "não autenticado" }, { status: 401 });
  const r = await resolverContexto(sessao, (await cookies()).get(COOKIE_LOJA)?.value ?? null);
  const pessoa = { nome: sessao.nome, email: sessao.email };
  if (r.tipo !== "ok") {
    return NextResponse.json({ pessoa, estado: r.tipo, lojas: r.tipo === "seletor" ? r.lojas.map((l) => ({ id: l.tenantId, nome: l.nome, papel: l.papel })) : (await lojasDaPessoa(sessao.identityId)).map((l) => ({ id: l.tenantId, nome: l.nome, papel: l.papel })) });
  }
  const { ctx } = r;
  return NextResponse.json({
    pessoa,
    estado: "ok",
    loja: { id: ctx.tenantId, nome: ctx.nomeLoja },
    papel: ctx.papel,
    revisor: ctx.ator.revisor,
    menu: [...menuPara(ctx.ator, "CHECKLISTS"), ...menuPara(ctx.ator, null)],
    permissoes: Object.fromEntries(ACOES.map((a) => [a, pode(ctx.ator, a)])),
  });
}
