import { AcessoNegado } from "@/lib/contexto";
import { ErroDeNegocio } from "@/lib/loja/erros";
import { ErroConvite } from "@/lib/convites";

export type Estado = { ok?: boolean; erro?: string; link?: string; aviso?: string };

// Converte erros previsíveis em mensagem para a tela. O resto vira uma frase neutra (e vai para o log).
export async function agir(fn: () => Promise<Partial<Estado> | void>): Promise<Estado> {
  try {
    return { ok: true, ...((await fn()) ?? {}) };
  } catch (e) {
    if (e instanceof ErroDeNegocio || e instanceof ErroConvite) return { erro: e.message };
    if (e instanceof AcessoNegado) return { erro: "Você não tem permissão para isto." };
    console.error("[app] erro inesperado:", e);
    return { erro: "Algo deu errado. Tente de novo em instantes." };
  }
}
