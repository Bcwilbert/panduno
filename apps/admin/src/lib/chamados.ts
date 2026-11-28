// Chamados de suporte na central: regras puras (sem banco). Os dados chegam do app da loja pelo worker (ver ARQUITETURA.md).
import type { Tom } from "@/components/pill";

export const STATUS_CHAMADO = [
  { valor: "ABERTO", rotulo: "Aberto", tom: "mel" },
  { valor: "EM_ANDAMENTO", rotulo: "Em andamento", tom: "neutro" },
  { valor: "RESPONDIDO", rotulo: "Respondido", tom: "verde" },
  { valor: "RESOLVIDO", rotulo: "Resolvido", tom: "bege" },
] as const satisfies readonly { valor: string; rotulo: string; tom: Tom }[];

export type StatusDoChamado = (typeof STATUS_CHAMADO)[number]["valor"];
export const STATUS_VALORES_CHAMADO = STATUS_CHAMADO.map((s) => s.valor) as StatusDoChamado[];
export const ROTULO_TIPO_CHAMADO = { PROBLEMA: "Problema", DUVIDA: "Dúvida", SUGESTAO: "Sugestão" } as const;
export const ROTULO_PAPEL_LOJA = { TITULAR: "Responsável pela loja", GERENTE: "Gerente", COLABORADOR: "Colaborador" } as Record<string, string>;
export const MAX_TEXTO_CHAMADO = 5000;
export const CHAMADOS_POR_PAGINA = 20;

export const codigoDoChamado = (numero: number) => `SUP-${String(numero).padStart(4, "0")}`;

export const infoStatus = (s: string) => STATUS_CHAMADO.find((x) => x.valor === s) ?? STATUS_CHAMADO[0];

export const statusValido = (s: unknown): s is StatusDoChamado => (STATUS_VALORES_CHAMADO as unknown[]).includes(s);

export function validarTextoDaEquipe(v: unknown): string {
  const t = typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "";
  if (!t) throw new Error("Escreva a resposta antes de enviar.");
  if (t.length > MAX_TEXTO_CHAMADO) throw new Error(`A resposta passou de ${MAX_TEXTO_CHAMADO} caracteres.`);
  return t;
}

// Escapa os curingas do LIKE: quem busca "100%" procura o texto, não "qualquer coisa".
export const termoDeBusca = (q: string) => `%${q.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export function tituloDoChamado(assunto: string | null, primeiraMensagem: string): string {
  if (assunto) return assunto;
  const linha = primeiraMensagem.split("\n")[0].trim();
  return linha.length > 80 ? `${linha.slice(0, 77)}...` : linha || "(sem texto)";
}

// "iPhone · Safari" a partir do user agent, para ler de relance. O texto original continua visível no detalhe.
export function resumirAparelho(ua: string | null): string {
  if (!ua) return "—";
  const so = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Aparelho desconhecido";
  const nav = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\/|CriOS\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "navegador desconhecido";
  return `${so} · ${nav}`;
}
