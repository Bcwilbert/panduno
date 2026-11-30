import { AcessoNegado } from "@/lib/contexto";
import { ErroDeNegocio, ErrosDeValidacao, type ErroDeCampo } from "@/lib/loja/erros";
import { ErroConvite } from "@/lib/convites";
import { registrarErro } from "@/lib/log";

export type Estado = { ok?: boolean; erro?: string; link?: string; aviso?: string; erros?: ErroDeCampo[]; id?: string; versao?: number; conflito?: boolean };

// Converte erros previsíveis em mensagem para a tela. O resto vira uma frase neutra (e vai para o log).
export async function agir(fn: () => Promise<Partial<Estado> | void>): Promise<Estado> {
  try {
    return { ok: true, ...((await fn()) ?? {}) };
  } catch (e) {
    if (e instanceof ErrosDeValidacao) return { erro: "Corrija os campos marcados e tente de novo.", erros: e.erros };
    if (e instanceof ErroDeNegocio || e instanceof ErroConvite) return { erro: e.message };
    if (e instanceof AcessoNegado) return { erro: "Você não tem permissão para isto." };
    registrarErro("[app] erro inesperado:", e);
    return { erro: "Algo deu errado. Tente de novo em instantes." };
  }
}
