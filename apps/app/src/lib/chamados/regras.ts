// Regras puras dos chamados de suporte (sem banco): rótulos, limites, validação do que a pessoa digitou e quem pode ver o quê.
import type { PapelLoja } from "@/generated/identity/enums";
import { ErroDeNegocio } from "@/lib/loja/erros";
import { pode } from "@/lib/permissoes";

export const TIPOS = ["PROBLEMA", "DUVIDA", "SUGESTAO"] as const;
export type Tipo = (typeof TIPOS)[number];
export const STATUS = ["ABERTO", "EM_ANDAMENTO", "RESPONDIDO", "RESOLVIDO"] as const;
export type Status = (typeof STATUS)[number];

export const ROTULO_TIPO: Record<Tipo, string> = { PROBLEMA: "Problema", DUVIDA: "Dúvida", SUGESTAO: "Sugestão" };
export const ROTULO_STATUS: Record<Status, string> = { ABERTO: "Aberto", EM_ANDAMENTO: "Em andamento", RESPONDIDO: "Respondido", RESOLVIDO: "Resolvido" };

export const MAX_ASSUNTO = 120;
export const MAX_TEXTO = 5000;
export const MAX_PAGINA = 300;
export const LIMITE_CHAMADOS_POR_HORA = 5;
export const LIMITE_MENSAGENS_POR_HORA = 20;

export const codigoDoChamado = (numero: number) => `SUP-${String(numero).padStart(4, "0")}`;

export type NovoChamado = { tipo: Tipo; assunto: string | null; descricao: string; pagina: string; viewport: string | null };

const aparar = (v: unknown) => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "");

// A página vem do navegador: só aceita caminho do próprio app (começa com uma barra, sem esquema nem host).
export function normalizarPagina(v: unknown): string {
  const p = aparar(v).slice(0, MAX_PAGINA);
  if (!p.startsWith("/") || p.startsWith("//") || /[\s\\]/.test(p)) return "/";
  return p;
}

export function normalizarViewport(v: unknown): string | null {
  const s = aparar(v);
  return /^\d{2,5}x\d{2,5}(@\d{1,2}(\.\d{1,2})?x)?$/.test(s) ? s : null;
}

export function validarNovoChamado(e: { tipo?: unknown; assunto?: unknown; descricao?: unknown; pagina?: unknown; viewport?: unknown }): NovoChamado {
  const tipo = (TIPOS as readonly string[]).includes(String(e.tipo)) ? (e.tipo as Tipo) : "PROBLEMA";
  const descricao = aparar(e.descricao);
  if (!descricao) throw new ErroDeNegocio("Conte o que está acontecendo para a gente poder ajudar.");
  if (descricao.length > MAX_TEXTO) throw new ErroDeNegocio(`A descrição passou de ${MAX_TEXTO} caracteres. Resuma um pouco.`);
  const assunto = aparar(e.assunto);
  if (assunto.length > MAX_ASSUNTO) throw new ErroDeNegocio(`O assunto passou de ${MAX_ASSUNTO} caracteres.`);
  return { tipo, assunto: assunto || null, descricao, pagina: normalizarPagina(e.pagina), viewport: normalizarViewport(e.viewport) };
}

export function validarResposta(texto: unknown): string {
  const t = aparar(texto);
  if (!t) throw new ErroDeNegocio("Escreva a mensagem antes de enviar.");
  if (t.length > MAX_TEXTO) throw new ErroDeNegocio(`A mensagem passou de ${MAX_TEXTO} caracteres.`);
  return t;
}

// Título curto para listas: o assunto, ou o começo da descrição.
export function tituloDoChamado(assunto: string | null, descricao: string): string {
  if (assunto) return assunto;
  const linha = descricao.split("\n")[0].trim();
  return linha.length > 80 ? `${linha.slice(0, 77)}...` : linha;
}

// Quem vê o quê: o titular vê todos os chamados da loja; os demais, só os que abriram. Sempre dentro da loja do contexto.
export type Espectador = { identityId: string; papel: PapelLoja; tenantId: string };
export type DonoDoChamado = { identityId: string; tenantId: string };

export function podeVerChamado(e: Espectador, t: DonoDoChamado): boolean {
  if (t.tenantId !== e.tenantId) return false;
  if (t.identityId === e.identityId) return true;
  return pode({ identityId: e.identityId, papel: e.papel, revisor: false, setorIds: [] }, "chamados.ver_todos");
}

// Responder é de quem abriu: o titular acompanha os chamados dos outros, mas não fala por eles.
export function podeResponderChamado(e: Espectador, t: DonoDoChamado): boolean {
  return t.tenantId === e.tenantId && t.identityId === e.identityId;
}

// Resposta do cliente reabre o que estava respondido ou resolvido; em andamento continua em andamento.
export function statusAposRespostaDoCliente(atual: Status): Status {
  return atual === "RESPONDIDO" || atual === "RESOLVIDO" ? "ABERTO" : atual;
}

// Há novidade da equipe que a pessoa ainda não viu?
export function temNaoLido(ultimaDaEquipeEm: Date | null, lidoEm: Date | null): boolean {
  if (!ultimaDaEquipeEm) return false;
  return !lidoEm || ultimaDaEquipeEm > lidoEm;
}
