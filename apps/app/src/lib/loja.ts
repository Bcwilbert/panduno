import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ModuloChave } from "@/lib/modulos";
import { getSessao, type Sessao } from "@/lib/sessao";
import { AcessoNegado, resolverContexto, type ContextoLoja, type Resolucao } from "@/lib/contexto";
import { modulosContratados } from "@/lib/loja/assinatura";
import { modulosAcessiveis, pode, podeVerAssinaturaComLojaPausada, type Acao, type Alvo, type Ator } from "@/lib/permissoes";

export const COOKIE_LOJA = "panduno_loja";

export const lerResolucao = cache(async function lerResolucao(): Promise<{ sessao: Sessao; resolucao: Resolucao } | null> {
  const sessao = await getSessao();
  if (!sessao) return null;
  const escolhida = (await cookies()).get(COOKIE_LOJA)?.value ?? null;
  return { sessao, resolucao: await resolverContexto(sessao, escolhida) };
});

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

// Página de módulo: quem chega por URL a um módulo que a loja não contratou (ou que ainda não existe) volta para o início, com aviso.
export async function exigirModulo(chave: ModuloChave): Promise<ContextoLoja> {
  const ctx = await exigirLoja();
  const acessiveis = modulosAcessiveis(ctx.ator, await modulosContratados(ctx.tenantId));
  if (!acessiveis.some((m) => m.chave === chave)) redirect("/?aviso=modulo");
  return ctx;
}

export async function exigirAcaoNaPagina(acao: Acao, modulo?: ModuloChave): Promise<ContextoLoja> {
  const ctx = modulo ? await exigirModulo(modulo) : await exigirLoja();
  if (!pode(ctx.ator, acao)) redirect("/");
  return ctx;
}

// "Minha assinatura": com a loja pronta segue a regra normal (assinatura.ver). Com a loja suspensa, só o titular
// entra, sem contexto de loja (nenhum banco da loja é aberto). Qualquer outro caso sai para a tela que já existia.
export type AcessoAssinatura =
  | { modo: "loja"; ctx: ContextoLoja }
  | { modo: "pausada"; tenantId: string; nomeLoja: string; nomeUsuario: string; ator: Ator };

export async function exigirAcessoAssinatura(): Promise<AcessoAssinatura> {
  const r = await lerResolucao();
  if (!r) redirect("/login");
  const { resolucao, sessao } = r;
  if (resolucao.tipo === "ok") {
    if (!pode(resolucao.ctx.ator, "assinatura.ver")) redirect("/");
    return { modo: "loja", ctx: resolucao.ctx };
  }
  if (resolucao.tipo === "suspensa" && podeVerAssinaturaComLojaPausada(resolucao.papel)) {
    const ator: Ator = { identityId: sessao.identityId, papel: resolucao.papel, revisor: false, setorIds: [] };
    return { modo: "pausada", tenantId: resolucao.tenantId, nomeLoja: resolucao.nomeLoja, nomeUsuario: sessao.nome, ator };
  }
  redirect(resolucao.tipo === "seletor" ? "/lojas" : "/preparando");
}
