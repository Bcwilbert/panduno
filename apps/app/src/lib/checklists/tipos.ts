// Tipos das regras puras de checklist. Nada aqui conhece banco, Next ou Prisma: o que entra e sai são dados simples,
// e quem chama (src/lib/loja/checklists) converte de/para o banco.

export type TipoItem = "SIM_NAO" | "TEXTO" | "ESCOLHA" | "NUMERO" | "CONTAGEM" | "FOTO";
export type Exigencia = "OBRIGATORIO" | "OPCIONAL" | "CRITICO";
// MISSING = sem resposta. INCONCLUSIVE = resposta sem evidência suficiente para decidir (ou aguardando revisão humana).
export type Veredito = "PASSED" | "FAILED" | "INCONCLUSIVE" | "MISSING";
export type VereditoDecidido = Exclude<Veredito, "MISSING">;

// O que o snapshot do item congela. Decimais viajam como texto normalizado.
export type RegraItem = {
  tipo: TipoItem;
  exigencia: Exigencia;
  unidade?: string | null;
  casas?: number;
  minimo?: string | null;
  maximo?: string | null;
  esperada?: boolean | null;
  opcoes?: readonly string[];
  opcoesAceitas?: readonly string[];
  revisaoHumana?: boolean;
  fotoMin?: number;
  fotoMax?: number;
};

export type Resposta =
  | { estado: "EM_BRANCO" }
  | { estado: "RESPONDIDA"; booleano?: boolean | null; texto?: string | null; escolha?: string | null; numero?: string | null; inteiro?: number | null };

// Parecer humano de uma foto. null = ainda não decidida.
export type ParecerFoto = "PASSED" | "FAILED" | "INCONCLUSIVE" | null;
export type FotoDoItem = { parecer: ParecerFoto };

export const obrigatorio = (e: Exigencia) => e !== "OPCIONAL";

export type Estado = "PREVISTA" | "ABERTA" | "EM_EXECUCAO" | "ENVIADA" | "EM_REVISAO" | "ENCERRADA" | "CANCELADA";
export type EstadoAcao = "ABERTA" | "EM_ANDAMENTO" | "AGUARDANDO_CONFERENCIA" | "VERIFICADA";
