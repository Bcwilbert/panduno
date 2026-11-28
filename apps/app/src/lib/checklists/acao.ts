import type { EstadoAcao } from "./tipos";

// Transições do plano de ação (PRD 12). A independência é de PESSOA, não de papel: quem corrigiu e o responsável atual
// (inclusive depois de uma reatribuição) nunca conferem.
export type EventoAcao = "iniciar" | "enviar_correcao" | "devolver" | "verificar";

const TABELA: Record<EventoAcao, Partial<Record<EstadoAcao, EstadoAcao>>> = {
  iniciar: { ABERTA: "EM_ANDAMENTO" },
  enviar_correcao: { ABERTA: "AGUARDANDO_CONFERENCIA", EM_ANDAMENTO: "AGUARDANDO_CONFERENCIA" },
  devolver: { AGUARDANDO_CONFERENCIA: "EM_ANDAMENTO" },
  verificar: { AGUARDANDO_CONFERENCIA: "VERIFICADA" },
};

export class AcaoInvalida extends Error {}

export function transicionarAcao(estado: EstadoAcao, evento: EventoAcao): EstadoAcao {
  const novo = TABELA[evento][estado];
  if (!novo) throw new AcaoInvalida("Esse passo não vale para o plano no estado em que ele está.");
  return novo;
}

export type PessoasDaAcao = { responsavelId: string; corretorId: string | null };

export type Conferencia = { ok: true } | { ok: false; motivo: string; faltaOutroRevisor?: boolean };

export function podeConferir(a: PessoasDaAcao, conferente: { identityId: string; revisor: boolean }): Conferencia {
  if (!conferente.revisor) return { ok: false, motivo: "Falta a permissão de revisão." };
  if (conferente.identityId === a.corretorId) return { ok: false, motivo: "Quem fez a correção não pode conferi-la. Peça a outra pessoa." };
  if (conferente.identityId === a.responsavelId) return { ok: false, motivo: "O responsável pelo plano não pode conferi-lo. Peça a outra pessoa." };
  return { ok: true };
}

// Se não existe NINGUÉM com permissão de revisão que seja diferente de quem corrigiu e do responsável, o plano fica
// em conferência com o aviso "Falta outro revisor" (e a tela oferece convidar ou designar).
export function faltaOutroRevisor(revisoresIds: string[], a: PessoasDaAcao): boolean {
  return !revisoresIds.some((id) => id !== a.corretorId && id !== a.responsavelId);
}

export type EnvioDeCorrecao = { intervencao: string; hashNovo: string; hashesAnteriores: string[]; enviadaDepoisDeAbrir: boolean };

// Prova nova de verdade: texto da intervenção, foto enviada depois da abertura e conteúdo diferente de tudo o que já
// foi anexado àquele item (um id novo para a foto antiga não vale).
export function validarEnvioDeCorrecao(e: EnvioDeCorrecao): { ok: true } | { ok: false; motivo: string } {
  if (e.intervencao.trim().length < 5) return { ok: false, motivo: "Conte o que você fez para corrigir." };
  if (!e.enviadaDepoisDeAbrir) return { ok: false, motivo: "Tire uma foto nova: a foto precisa ser de depois da correção." };
  if (e.hashesAnteriores.includes(e.hashNovo)) return { ok: false, motivo: "Essa foto já foi usada antes. Tire uma foto nova do equipamento." };
  return { ok: true };
}

export const acaoAtrasada = (estado: EstadoAcao, prazoEm: Date | null, agora: Date) => estado !== "VERIFICADA" && prazoEm !== null && agora.getTime() > prazoEm.getTime();
