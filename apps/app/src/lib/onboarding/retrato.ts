// Retrato da loja (onboarding-ia, ticket 07): o dossiê em linguagem simples, por assunto, e o resumo final que só
// afirma fatos confirmados. Puro: nada aqui toca banco nem rede.
import { z } from "zod";
import { ASSUNTOS, horariosDe, itensDoAssunto, semAcento, type AssuntoId, type Dossie, type ItemId } from "./dossie";

export type LinhaRetrato = {
  item: ItemId;
  rotulo: string;
  valor: string | null;
  // informado/confirmado: só o valor; nao_informado: selo "Não informado" e "Completar"; mudanca: valor atual e selo "Mudança a confirmar".
  situacao: "informado" | "nao_informado" | "mudanca";
  proposto: string | null;
};

export type BlocoRetrato = { assunto: AssuntoId; nome: string; linhas: LinhaRetrato[] };

export function montarRetrato(d: Dossie): BlocoRetrato[] {
  return ASSUNTOS.map((a) => ({
    assunto: a.id,
    nome: a.nome,
    linhas: itensDoAssunto(a.id).map((i) => {
      const f = d[i.id] as (Dossie[ItemId] & { valorProposto?: string | null }) | undefined;
      const proposto = f?.valorProposto ?? null;
      const valor = f && f.situacao !== "NAO_INFORMADO" ? f.valor : null;
      return { item: i.id, rotulo: i.rotulo, valor, proposto, situacao: proposto ? "mudanca" : valor ? "informado" : "nao_informado" };
    }),
  }));
}

// Retrato parcial: alguma lacuna sem valor (o titular parou antes ou bateu o limite de turnos).
export const retratoParcial = (blocos: BlocoRetrato[]) => blocos.some((b) => b.linhas.some((l) => l.situacao === "nao_informado"));
export const temMudancaPendente = (blocos: BlocoRetrato[]) => blocos.some((b) => b.linhas.some((l) => l.situacao === "mudanca"));

// O que depende de cada item: depois de confirmar uma correção, só isso é refeito (B5). O resultado do 08 lê daqui.
export const DEPENDENCIAS: Record<ItemId, readonly ("resumo" | "sugestao_abertura_caixa" | "pontos")[]> = {
  tipo_operacao: ["resumo", "sugestao_abertura_caixa"],
  tem_caixa: ["resumo", "sugestao_abertura_caixa"],
  dias_funcionamento: ["resumo", "sugestao_abertura_caixa", "pontos"],
  horario_atendimento: ["resumo", "sugestao_abertura_caixa", "pontos"],
  chegada_equipe: ["resumo", "sugestao_abertura_caixa", "pontos"],
  primeira_atividade: ["resumo"],
  funcao_caixa: ["resumo", "sugestao_abertura_caixa"],
  praca_caixa: ["resumo", "sugestao_abertura_caixa"],
  horario_abertura_caixa: ["resumo", "sugestao_abertura_caixa", "pontos"],
  pico: ["resumo", "sugestao_abertura_caixa", "pontos"],
};

// Resumo fiel montado pelo código: de 3 a 6 linhas, só com fatos confirmados; o que faltou aparece escrito.
export function resumoFiel(d: Dossie): string[] {
  const v = (id: ItemId) => (d[id]?.situacao === "CONFIRMADO" ? d[id]!.valor : null);
  const linhas: string[] = [];
  linhas.push(v("tipo_operacao") ? `A loja é ${v("tipo_operacao")}.` : "O tipo de loja não foi informado.");
  const dias = v("dias_funcionamento");
  const horario = v("horario_atendimento");
  linhas.push(dias && horario ? `Atende ${dias}, ${horario}.` : dias ? `Atende ${dias}; o horário não foi informado.` : horario ? `Atende ${horario}; os dias não foram informados.` : "Os dias e o horário de atendimento não foram informados.");
  if (v("chegada_equipe") || v("primeira_atividade")) linhas.push([v("chegada_equipe") ? `A equipe chega ${v("chegada_equipe")}` : null, v("primeira_atividade") ? `e começa por ${v("primeira_atividade")}` : null].filter(Boolean).join(" ") + ".");
  else linhas.push("A chegada da equipe não foi informada.");
  const quem = v("funcao_caixa");
  const onde = v("praca_caixa");
  const hora = v("horario_abertura_caixa");
  linhas.push(quem || hora ? `O caixa é aberto${quem ? ` por ${quem}` : ""}${onde ? ` no ${onde}` : ""}${hora ? ` ${hora}` : ""}.` : "A abertura do caixa não foi informada.");
  if (v("pico")) linhas.push(`O movimento aperta ${v("pico")}.`);
  return linhas.slice(0, 6).map((l) => l.replace(/\s+/g, " ").replace(/\s\./g, ".").trim());
}

export const RESUMO_DA_IA = z.object({ linhas: z.array(z.string().trim().min(3).max(200)).min(3).max(6) });

const DIAS = /\b(segunda|terca|quarta|quinta|sexta|sabado|domingo|feriado)s?\b/g;

// C1: o resumo da IA só vale se não afirmar nada que não está no dossiê confirmado: nenhum número, horário, dia da
// semana ou nome próprio que não apareça nos valores confirmados. Se escorregar em qualquer linha, vale o resumo do código.
export function resumoDaIaEhFiel(linhas: string[], d: Dossie): boolean {
  const confirmados = Object.values(d).filter((f) => f?.situacao === "CONFIRMADO" && f.valor).map((f) => f!.valor!);
  const base = semAcento(confirmados.join(" | "));
  const horasBase = new Set(confirmados.flatMap(horariosDe));
  for (const l of linhas) {
    const t = semAcento(l);
    for (const h of horariosDe(l)) if (!horasBase.has(h)) return false;
    for (const n of t.match(/\d+/g) ?? []) if (!base.includes(n)) return false;
    for (const dia of t.match(DIAS) ?? []) if (!base.includes(dia.replace(/s$/, ""))) return false;
    // Nome próprio no meio da frase (maiúscula depois da primeira palavra) que não está nos fatos: pessoa ou lugar inventado.
    const palavras = l.split(/\s+/).slice(1);
    for (const p of palavras) {
      const limpa = p.replace(/[^\p{L}]/gu, "");
      if (limpa.length >= 2 && /^\p{Lu}/u.test(limpa) && !base.includes(semAcento(limpa))) return false;
    }
  }
  return true;
}

// Instruções do resumo final (uma chamada, na confirmação do retrato). Só os fatos confirmados vão.
export function sistemaDoResumo(d: Dossie): string {
  const fatos = Object.values(d)
    .filter((f) => f?.situacao === "CONFIRMADO" && f.valor)
    .map((f) => `- ${f!.item}: ${f!.valor}`)
    .join("\n");
  return [
    "Você é o Panduno, o assistente automático do sistema Panduno. Escreva o resumo de como a loja funciona, para o titular.",
    "Use só os fatos abaixo, confirmados pelo titular. Não acrescente dia, pessoa, número, horário nem atividade que não esteja neles. O que faltou, diga que não foi informado.",
    "De 3 a 6 linhas curtas, em português do dia a dia, tratando por você, sem emoji, sem negrito.",
    "Fatos confirmados:",
    fatos || "- (nenhum)",
    'Responda somente com um objeto JSON: {"linhas": ["...", "..."]}',
  ].join("\n");
}
