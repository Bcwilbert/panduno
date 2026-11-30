// Dossiê da loja (onboarding-ia, ticket 06): a lista fixa do que o Panduno precisa saber, em cinco assuntos, e a
// conferência em código de cada fato que a IA propõe. A IA sugere; o código decide o que vale.
// Base: spec, seção "Roteiro e dossiê" (blocos 1 a 4 e, do bloco 9, só abertura de caixa e pico).

export type AssuntoId = "operacao" | "atendimento" | "rotina" | "equipe" | "caixa";
export type ItemId =
  | "tipo_operacao"
  | "tem_caixa"
  | "dias_funcionamento"
  | "horario_atendimento"
  | "chegada_equipe"
  | "primeira_atividade"
  | "funcao_caixa"
  | "praca_caixa"
  | "horario_abertura_caixa"
  | "pico";

export type Situacao = "INFORMADO" | "A_CONFIRMAR" | "CONFIRMADO" | "NAO_INFORMADO";

type Item = {
  id: ItemId;
  assunto: AssuntoId;
  rotulo: string;
  // Pergunta de reserva (quando a fala vem do código, como na retomada).
  pergunta: string;
  // O trecho citado precisa ter cara deste item (não basta existir na mensagem).
  confere: (trecho: string) => boolean;
  // Horários do valor precisam aparecer no trecho (uma hora sem fonte não entra).
  horario?: boolean;
};

const tem = (r: RegExp) => (t: string) => r.test(semAcento(t));
export const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const HORA = /\b([01]?\d|2[0-3])\s*(?:h|:|horas?\b)\s*([0-5]\d)?/i;
const temHora = (t: string) => HORA.test(t) || /\b(meio[- ]dia|meia[- ]noite)\b/i.test(semAcento(t));
const CAIXA = /\bcaixa\b/;

export const ITENS: readonly Item[] = [
  { id: "tipo_operacao", assunto: "operacao", rotulo: "Tipo de loja", pergunta: "Como é a sua loja? O que vocês fazem aí?", confere: (t) => t.trim().length >= 3 },
  { id: "tem_caixa", assunto: "operacao", rotulo: "Abertura de caixa", pergunta: "Aí na loja tem abertura de caixa, com troco e conferência?", confere: tem(CAIXA) },
  {
    id: "dias_funcionamento",
    assunto: "atendimento",
    rotulo: "Dias de atendimento",
    pergunta: "Em quais dias vocês abrem?",
    confere: tem(/\b(segunda|terca|quarta|quinta|sexta|sabado|domingo|todo dia|todos os dias|fim de semana|feriado|seg|ter|qua|qui|sex|sab|dom)\b/),
  },
  {
    id: "horario_atendimento",
    assunto: "atendimento",
    rotulo: "Horário de atendimento",
    pergunta: "De que horas a que horas vocês atendem?",
    confere: (t) => temHora(t) && /\b(abr|atend|funcion|fech|loja|aberto|aberta|das|ate|salao|portas?)/.test(semAcento(t)),
    horario: true,
  },
  { id: "chegada_equipe", assunto: "rotina", rotulo: "Chegada da equipe", pergunta: "A que horas chega a primeira pessoa da equipe?", confere: (t) => temHora(t) && /\b(cheg|entr|comec|abre a porta)/.test(semAcento(t)), horario: true },
  { id: "primeira_atividade", assunto: "rotina", rotulo: "O que acontece primeiro", pergunta: "O que a primeira pessoa faz quando chega?", confere: (t) => t.trim().length >= 3 },
  { id: "funcao_caixa", assunto: "equipe", rotulo: "Quem abre o caixa", pergunta: "Quem assume o caixa nesse turno? Pode ser a função, como gerente ou atendente.", confere: tem(CAIXA) },
  { id: "praca_caixa", assunto: "equipe", rotulo: "Onde fica o caixa", pergunta: "O caixa fica no salão, no balcão ou em outro lugar?", confere: tem(/\b(caixa|balcao|salao|frente|entrada|loja)\b/) },
  { id: "horario_abertura_caixa", assunto: "caixa", rotulo: "Abertura do caixa", pergunta: "A que horas essa pessoa abre o caixa?", confere: (t) => temHora(t) && CAIXA.test(semAcento(t)), horario: true },
  { id: "pico", assunto: "caixa", rotulo: "Horário de pico", pergunta: "Qual é a hora em que mais aperta?", confere: (t) => temHora(t) || /\b(pico|movimento|aperta|cheio|lota|corrido)\b/.test(semAcento(t)), horario: false },
];

export const ASSUNTOS: readonly { id: AssuntoId; nome: string }[] = [
  { id: "operacao", nome: "Operação" },
  { id: "atendimento", nome: "Atendimento" },
  { id: "rotina", nome: "Rotina" },
  { id: "equipe", nome: "Equipe" },
  { id: "caixa", nome: "Caixa e pico" },
];

export const itemPorId = (id: string): Item | undefined => ITENS.find((i) => i.id === id);
export const itensDoAssunto = (a: AssuntoId) => ITENS.filter((i) => i.assunto === a);

// Limite de turnos por levantamento (B8): mensagens do titular, retomadas incluídas.
export const LIMITE_TURNOS = 30;

export type Fato = { item: ItemId; valor: string | null; situacao: Situacao; mensagemId: string | null; trecho: string | null; valorProposto?: string | null; proposta?: boolean };
export type Dossie = Partial<Record<ItemId, Fato>>;

const normaliza = (t: string) => semAcento(t).replace(/\s+/g, " ").trim();
// Horários como números ("18h", "18:00", "18 horas" -> "18:00"; "17h30" -> "17:30"), para comparar valor e trecho.
export function horariosDe(t: string): string[] {
  const saida: string[] = [];
  for (const m of semAcento(t).matchAll(/\b([01]?\d|2[0-3])\s*(?:h|:|horas?\b)\s*([0-5]\d)?/g)) saida.push(`${m[1].padStart(2, "0")}:${m[2] ?? "00"}`);
  if (/\bmeio[- ]dia\b/.test(semAcento(t))) saida.push("12:00");
  if (/\bmeia[- ]noite\b/.test(semAcento(t))) saida.push("00:00");
  return saida;
}

export type PropostaFato = { item: string; valor: string; mensagemId: string; trecho: string };
export type Recusa = { item: string; motivo: "item_desconhecido" | "sem_fonte" | "citacao_inexistente" | "outro_assunto" | "hora_sem_fonte" };

// Confere cada fato proposto pela IA contra as mensagens do titular desta conversa (já minimizadas).
export function conferirFatos(propostas: PropostaFato[], mensagensDoTitular: ReadonlyMap<string, string>, atual: Dossie): { aceitos: Fato[]; recusados: Recusa[] } {
  const aceitos: Fato[] = [];
  const recusados: Recusa[] = [];
  for (const p of propostas) {
    const item = itemPorId(p.item);
    if (!item) {
      recusados.push({ item: p.item, motivo: "item_desconhecido" });
      continue;
    }
    const trecho = (p.trecho ?? "").trim();
    const valor = (p.valor ?? "").trim();
    if (!trecho || !valor || !p.mensagemId) {
      recusados.push({ item: p.item, motivo: "sem_fonte" });
      continue;
    }
    const mensagem = mensagensDoTitular.get(p.mensagemId);
    if (!mensagem || !normaliza(mensagem).includes(normaliza(trecho))) {
      recusados.push({ item: p.item, motivo: "citacao_inexistente" });
      continue;
    }
    if (!item.confere(trecho)) {
      recusados.push({ item: p.item, motivo: "outro_assunto" });
      continue;
    }
    if (item.horario) {
      const doTrecho = new Set(horariosDe(trecho));
      const doValor = horariosDe(valor);
      if (doValor.length === 0 || doValor.some((h) => !doTrecho.has(h))) {
        recusados.push({ item: p.item, motivo: "hora_sem_fonte" });
        continue;
      }
    }
    // Item já confirmado: vira mudança a confirmar; o valor confirmado continua valendo até o titular confirmar (B5).
    const proposta = atual[item.id]?.situacao === "CONFIRMADO";
    aceitos.push({ item: item.id, valor: valor.slice(0, 200), situacao: "INFORMADO", mensagemId: p.mensagemId, trecho: trecho.slice(0, 300), proposta });
  }
  return { aceitos, recusados };
}

// Um assunto está resolvido quando todo item dele tem valor ou foi deixado em aberto pelo titular.
export const resolvido = (f?: Fato) => !!f && f.situacao !== "A_CONFIRMAR" && (f.situacao === "NAO_INFORMADO" || !!f.valor);
export const assuntoResolvido = (a: AssuntoId, d: Dossie) => itensDoAssunto(a).every((i) => resolvido(d[i.id]));
export const assuntoConfirmado = (a: AssuntoId, d: Dossie) => itensDoAssunto(a).every((i) => d[i.id]?.situacao === "CONFIRMADO" || d[i.id]?.situacao === "NAO_INFORMADO");

export type Passo = { tipo: "perguntar"; item: ItemId } | { tipo: "conferir"; assunto: AssuntoId } | { tipo: "fim" };

// O que vem agora. O código decide; a IA só dá voz. Item confirmado ou deixado em aberto nunca volta.
export function proximoPasso(d: Dossie): Passo {
  for (const a of ASSUNTOS) {
    const pendente = itensDoAssunto(a.id).find((i) => !resolvido(d[i.id]));
    if (pendente) return { tipo: "perguntar", item: pendente.id };
    if (!assuntoConfirmado(a.id, d)) return { tipo: "conferir", assunto: a.id };
  }
  return { tipo: "fim" };
}

export type ProgressoAssunto = { id: AssuntoId; nome: string; estado: "feito" | "atual" | "pendente" };
export function progresso(d: Dossie): ProgressoAssunto[] {
  const p = proximoPasso(d);
  const atual = p.tipo === "perguntar" ? itemPorId(p.item)!.assunto : p.tipo === "conferir" ? p.assunto : null;
  const indiceAtual = atual === null ? ASSUNTOS.length : ASSUNTOS.findIndex((a) => a.id === atual);
  return ASSUNTOS.map((a, i) => ({ ...a, estado: i < indiceAtual ? "feito" : i === indiceAtual ? "atual" : "pendente" }));
}

// "Está certo" (resposta rápida) ou um sim curto confirma o assunto devolvido; "Quero corrigir" mantém como informado.
export const confirmaBloco = (texto: string) => /^(esta certo|está certo|sim|isso|isso mesmo|certo|correto|ta certo|tá certo|exato)[.!]*$/i.test(texto.trim());
export const corrigeBloco = (texto: string) => /^quero corrigir[.!]*$/i.test(texto.trim());

// Respostas que deixam um item em aberto sem insistência.
export const deixaEmAberto = (texto: string) => /^(nao sei|não sei|prefiro nao dizer|prefiro não dizer|depois eu vejo|depois)[.!]*$/i.test(texto.trim());
