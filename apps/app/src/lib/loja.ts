import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSessao, type Sessao } from "@/lib/sessao";
import { AcessoNegado, resolverContexto, type ContextoLoja, type Resolucao } from "@/lib/contexto";
import { pode, type Acao, type Alvo } from "@/lib/permissoes";

export const COOKIE_LOJA = "panduno_loja";

export async function lerResolucao(): Promise<{ sessao: Sessao; resolucao: Resolucao } | null> {
  const sessao = await getSessao();
  if (!sessao) return null;
  const escolhida = (await cookies()).get(COOKIE_LOJA)?.value ?? null;
  return { sessao, resolucao: await resolverContexto(sessao, escolhida) };
}

// Para as páginas da loja: leva para login, seletor ou "preparando" quando for o caso.
export async function exigirLoja(): Promise<ContextoLoja> {
  const r = await lerResolucao();
  if (!r) redirect("/login");
  switch (r.resolucao.tipo) {
    case "ok":
      return r.resolucao.ctx;
    case "seletor":
      redirect("/lojas");
    default:
      redirect("/preparando");
  }
}

// A barreira de verdade: páginas e ações do servidor chamam isto. O menu só esconde o link.
export async function exigirAcao(acao: Acao, alvo?: Alvo): Promise<ContextoLoja> {
  const ctx = await exigirLoja();
  if (!pode(ctx.ator, acao, alvo)) throw new AcessoNegado();
  return ctx;
}

export async function exigirAcaoNaPagina(acao: Acao): Promise<ContextoLoja> {
  const ctx = await exigirLoja();
  if (!pode(ctx.ator, acao)) redirect("/");
  return ctx;
}
