// Dossiê da loja (onboarding-ia, ticket 06): a lista fixa do que o Panduno precisa saber, em cinco assuntos, e a
// conferência em código de cada fato que a IA propõe. A IA sugere; o código decide o que vale.
// Base: spec, seção "Roteiro e dossiê" (blocos 1 a 4 e, do bloco 9, só abertura de caixa e pico).
import { minimizarTexto } from "./minimizar";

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
const temHora = (t: string) => horariosDe(t).length > 0;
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

// paramosNa: o assunto com o artigo, para a fala de retomada ("Da última vez paramos na operação.").
export const ASSUNTOS: readonly { id: AssuntoId; nome: string; paramosNa: string }[] = [
  { id: "operacao", nome: "Operação", paramosNa: "na operação" },
  { id: "atendimento", nome: "Atendimento", paramosNa: "no atendimento" },
  { id: "rotina", nome: "Rotina", paramosNa: "na rotina" },
  { id: "equipe", nome: "Equipe", paramosNa: "na equipe" },
  { id: "caixa", nome: "Caixa e pico", paramosNa: "no caixa e no pico" },
];

export const itemPorId = (id: string): Item | undefined => ITENS.find((i) => i.id === id);
export const itensDoAssunto = (a: AssuntoId) => ITENS.filter((i) => i.assunto === a);

// Limite de turnos por levantamento (B8): mensagens do titular, retomadas incluídas.
export const LIMITE_TURNOS = 30;

export type Fato = { item: ItemId; valor: string | null; situacao: Situacao; mensagemId: string | null; trecho: string | null; valorProposto?: string | null; proposta?: boolean };
export type Dossie = Partial<Record<ItemId, Fato>>;

const normaliza = (t: string) => semAcento(t).replace(/\s+/g, " ").trim();

const NUMEROS: Record<string, number> = {
  uma: 1, um: 1, duas: 2, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12,
  treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20,
  "vinte e uma": 21, "vinte e um": 21, "vinte e duas": 22, "vinte e dois": 22, "vinte e tres": 23,
};
const NUMERO = `(${Object.keys(NUMEROS).sort((a, b) => b.length - a.length).join("|")}|[01]?\\d|2[0-3])`;
// Hora falada: "às 18", "das 10 às 22", "sete da manhã", "6 e meia", "seis e pouco". Só conta com um marcador de hora
// antes (às, das, até, pelas, umas) ou um complemento depois (e meia, da manhã...), para "12 funcionários" não virar hora.
// Palavras que podem vir logo depois de uma hora falada sem "h" ("às 18 e o pico...", "das 10 às 22").
const LIGA_HORA = new Set(["e", "ou", "as", "ate", "da", "de", "do", "em", "no", "na", "pra", "para", "horas", "hora", "h", "mais", "menos", "que", "quando", "depois", "antes", "ai", "porque", "pelas", "a", "o", "mas", "tambem", "certinho", "ponto"]);
const FALADA = new RegExp(`\\b(?:(as|das|ate|pelas|umas)\\s+)?${NUMERO}(?:\\s+e\\s+(meia|quinze|trinta|pouco))?(?:\\s+da\\s+(manha|tarde|noite|madrugada))?\\b`, "g");

// Horários como números ("18h", "18:00", "18 horas" -> "18:00"; "17h30" -> "17:30"; "sete da manhã" -> "07:00";
// "meio-dia e meia" -> "12:30"), para comparar valor e trecho.
export function horariosDe(t: string): string[] {
  const saida: string[] = [];
  let resto = semAcento(t);
  resto = resto.replace(/\b(meio[- ]dia|meia[- ]noite)(\s+e\s+meia)?\b/g, (_, qual: string, meia?: string) => {
    saida.push(`${qual.startsWith("meio") ? "12" : "00"}:${meia ? "30" : "00"}`);
    return " ";
  });
  // "24h" (loja aberta o dia inteiro) é hora, para não virar valor sem prova ("padaria 24h").
  resto = resto.replace(/\b24\s*(?:h|horas?)\b/g, () => {
    saida.push("24:00");
    return " ";
  });
  // Hora em número, com o período depois ("7h da noite" = 19:00, "6h da tarde" = 18:00).
  resto = resto.replace(/\b([01]?\d|2[0-3])\s*(?:h|:|horas?\b)(?:\s*([0-5]\d))?(?:\s+da\s+(manha|tarde|noite|madrugada))?/g, (_, h: string, m?: string, periodo?: string) => {
    let n = Number(h);
    if ((periodo === "tarde" || periodo === "noite") && n < 12) n += 12;
    saida.push(`${String(n).padStart(2, "0")}:${m ?? "00"}`);
    return " ";
  });
  for (const m of resto.matchAll(FALADA)) {
    const [, marcador, numero, fracao, periodo] = m;
    if (!marcador && !fracao && !periodo) continue;
    // Marcador seguido de número e substantivo não é hora ("umas 12 pessoas", "até 10 pedidos", "as duas lojas").
    if (!fracao && !periodo) {
      const seguinte = /^\s+([a-z]+)/.exec(resto.slice((m.index ?? 0) + m[0].length))?.[1];
      if (seguinte && !LIGA_HORA.has(seguinte)) continue;
    }
    let h = NUMEROS[numero] ?? Number(numero);
    if (!(h >= 0 && h <= 23)) continue;
    if ((periodo === "tarde" || periodo === "noite") && h < 12) h += 12;
    const min = fracao === "meia" || fracao === "trinta" ? "30" : fracao === "quinze" ? "15" : "00";
    saida.push(`${String(h).padStart(2, "0")}:${min}`);
  }
  return saida;
}

// Palavras que denunciam OUTRO item num trecho curto ("o salão abre às 18h" respondido à pergunta do caixa).
const GRUPOS: { palavra: RegExp; itens: readonly ItemId[] }[] = [
  { palavra: /\bcaixa\b/, itens: ["tem_caixa", "funcao_caixa", "praca_caixa", "horario_abertura_caixa"] },
  { palavra: /\b(cheg\w*|cozinha)\b/, itens: ["chegada_equipe", "primeira_atividade"] },
  { palavra: /\b(salao|atend\w*)\b/, itens: ["horario_atendimento", "dias_funcionamento", "praca_caixa"] },
  { palavra: /\b(pico|movimento)\b/, itens: ["pico"] },
];
const deOutroItem = (item: ItemId, trecho: string) => GRUPOS.some((g) => !g.itens.includes(item) && g.palavra.test(semAcento(trecho)));

// Hora do item: só a que está na mesma oração da palavra do item. Um item mais específico manda na oração
// ("o caixa abre às 6h" não é horário de atendimento, mesmo com "abre").
const HORA_DO_ITEM: Partial<Record<ItemId, { palavra: RegExp; acima: RegExp[] }>> = {
  horario_abertura_caixa: { palavra: /\bcaixa\b/, acima: [] },
  chegada_equipe: { palavra: /\b(cheg\w*|entr\w*|comec\w*)/, acima: [/\bcaixa\b/] },
  horario_atendimento: { palavra: /\b(abr\w*|atend\w*|funcion\w*|fech\w*|aberto|aberta|salao|loja|das|ate)\b/, acima: [/\bcaixa\b/, /\b(cheg\w*|entr\w*|comec\w*)/] },
};
// Orações: separa por pontuação e por "e" que não seja parte de hora ("6 e meia"). "O caixa abre às 6h e fechamos às
// 22h" vira duas orações.
const oracoes = (t: string) => semAcento(t).split(/[.;!?,]|\s+e\s+(?!(?:meia|quinze|trinta|pouco)\b|\d)/).map((o) => o.trim()).filter(Boolean);
function horasDoItem(item: ItemId, trecho: string, perguntado: boolean): Set<string> {
  const regra = HORA_DO_ITEM[item];
  if (!regra) return new Set(horariosDe(trecho));
  const os = oracoes(trecho);
  // Oração do item sem hora: o sujeito continua na seguinte ("O caixa e a cozinha abrem às 6h").
  const comSujeito = os.map((o, i) => (horariosDe(o).length === 0 && os[i + 1] ? `${o} ${os[i + 1]}` : o));
  let alvo = comSujeito.filter((o) => regra.palavra.test(o) && !regra.acima.some((r) => r.test(o)));
  // Resposta curta ao item que acabou de ser perguntado ("Às 9h"): vale a oração que não fala de outro item.
  if (alvo.length === 0 && perguntado) {
    const outros = Object.entries(HORA_DO_ITEM).filter(([id]) => id !== item).map(([, r]) => r!.palavra);
    alvo = os.filter((o) => !outros.some((r) => r.test(o)));
  }
  return new Set(alvo.flatMap(horariosDe));
}

// O valor precisa estar apoiado no trecho: as palavras do valor aparecem nele (fora as horas, conferidas à parte).
const VAZIAS = new Set(["de", "da", "do", "das", "dos", "em", "no", "na", "nos", "nas", "com", "uma", "para", "pra", "por", "que", "aos", "ate", "entre"]);
const palavras = (t: string) => semAcento(t).replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !VAZIAS.has(w) && !/^\d/.test(w));
function valorApoiado(item: ItemId, valor: string, trecho: string): boolean {
  const v = semAcento(valor);
  const t = semAcento(trecho);
  if (item === "tem_caixa") {
    const nao = /\b(nao|nunca|sem)\b/;
    return nao.test(v) ? nao.test(t) : !nao.test(t) && /\b(sim|tem|temos|claro|abre|abrimos|abrem|caixa)\b/.test(t);
  }
  // Hora do valor só com a mesma hora no trecho, em qualquer item (o pico também: "na hora do almoço" não vira
  // "12h às 14h"), e número do valor só com o mesmo número no trecho.
  // (Nos itens de hora, a conferência por oração vem depois e dá o motivo "hora_sem_fonte".)
  const horasDoTrecho = new Set(horariosDe(t));
  if (!itemPorId(item)?.horario && horariosDe(v).some((h) => !horasDoTrecho.has(h))) return false;
  const numerosDoTrecho = new Set(t.match(/\d+/g) ?? []);
  if ((v.replace(/\b([01]?\d|2[0-4])\s*(h|:|horas?)\s*([0-5]\d)?/g, " ").match(/\d+/g) ?? []).some((n) => !numerosDoTrecho.has(n))) return false;
  const doTrecho = palavras(t);
  const doValor = palavras(v).filter((w) => horariosDe(w).length === 0 && !NUMEROS[w]);
  return doValor.every((w) => doTrecho.some((x) => x === w || (w.length >= 5 && x.startsWith(w.slice(0, 5)))));
}

// Na tela, o valor entra sem artigo nem preposição no começo (especificação A4, regra por campo revista com o QA): o código
// tira no máximo UMA palavra inicial, e só onde a regra do campo manda. Maiúsculas não mudam.
//  - horários: "às", "as", "das", "da", "de" ou "a" só antes de algarismo ("das 18h às 23h" → "18h às 23h"; "a partir das
//    18h", "em torno das 12h" e "à noite" ficam inteiros);
//  - dias: "de", "às" ou "aos" só antes de dia da semana ("de terça a sábado" → "terça a sábado"; "todos os dias" fica);
//  - praça, quem abre e quem faz: só artigo ou artigo com preposição ("em frente ao balcão" fica inteiro);
//  - tipo de loja, primeira tarefa e o resto: nada sai.
const ANTES_DE_HORA = new Set(["às", "as", "das", "da", "de", "a"]);
const ANTES_DE_DIA = new Set(["de", "às", "aos"]);
const ARTIGOS = new Set(["o", "a", "os", "as", "no", "na", "nos", "nas", "do", "da", "dos", "das", "ao", "à"]);
const DIA_DA_SEMANA = /^(segunda|terca|quarta|quinta|sexta|sabado|domingo)s?(-feiras?)?$/;
const CAMPOS_DE_HORA: readonly ItemId[] = ["horario_atendimento", "chegada_equipe", "horario_abertura_caixa", "pico"];
const CAMPOS_DE_NOME: readonly ItemId[] = ["praca_caixa", "funcao_caixa"];
export function semArtigoInicial(item: ItemId, v: string): string {
  const t = v.trim();
  const m = /^(\S+)\s+(\S+)([\s\S]*)$/.exec(t);
  if (!m) return t;
  const [, primeira, segunda] = m;
  const p = primeira.toLowerCase();
  const sai = CAMPOS_DE_HORA.includes(item)
    ? ANTES_DE_HORA.has(p) && /^\d/.test(segunda)
    : item === "dias_funcionamento"
      ? ANTES_DE_DIA.has(p) && DIA_DA_SEMANA.test(semAcento(segunda).replace(/[,;.]+$/, ""))
      : CAMPOS_DE_NOME.includes(item) && ARTIGOS.has(p);
  return sai ? t.slice(primeira.length).trimStart() : t;
}

// O titular disse que a loja NÃO tem caixa (leva ao "Não se aplica" e à linha "a loja não tem caixa"). Dúvida não conta:
// "não sei" e "não tenho certeza" não são "não tem". Uma regra só para o resumo e para a sugestão.
export const negaCaixa = (v: string) => /^(nao|n)\b(?!\s+(sei|tenho certeza))|nao tem|sem caixa/.test(semAcento(v.trim()));

// O valor do fato é texto do modelo: sai minimizado, numa linha só e curto antes de gravar ou voltar ao roteiro.
export const VALOR_MAX = 80;
export const limparValor = (v: string) => minimizarTexto(v.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim()).slice(0, VALOR_MAX).trim();

export type PropostaFato = { item: string; valor: string; mensagemId: string; trecho: string };
export type Recusa = { item: string; motivo: "item_desconhecido" | "sem_fonte" | "citacao_inexistente" | "outro_assunto" | "hora_sem_fonte" | "valor_sem_apoio" };
// itemPerguntado e ultimaMensagemId: a resposta curta ("Tem sim.", "Às 9h") só vale para o item que a conversa acabou de
// perguntar e na última mensagem do titular.
export type ContextoConferencia = { itemPerguntado?: string | null; ultimaMensagemId?: string | null };

// Confere cada fato proposto pela IA contra as mensagens do titular desta conversa (já minimizadas).
export function conferirFatos(propostas: PropostaFato[], mensagensDoTitular: ReadonlyMap<string, string>, atual: Dossie, contexto: ContextoConferencia = {}): { aceitos: Fato[]; recusados: Recusa[] } {
  const aceitos: Fato[] = [];
  const recusados: Recusa[] = [];
  for (const p of propostas) {
    const item = itemPorId(p.item);
    if (!item) {
      recusados.push({ item: p.item, motivo: "item_desconhecido" });
      continue;
    }
    const trecho = (p.trecho ?? "").trim();
    const valor = limparValor(p.valor ?? "");
    if (!trecho || !valor || !p.mensagemId) {
      recusados.push({ item: p.item, motivo: "sem_fonte" });
      continue;
    }
    const mensagem = mensagensDoTitular.get(p.mensagemId);
    if (!mensagem || !normaliza(mensagem).includes(normaliza(trecho))) {
      recusados.push({ item: p.item, motivo: "citacao_inexistente" });
      continue;
    }
    const perguntado = item.id === contexto.itemPerguntado && !!p.mensagemId && p.mensagemId === contexto.ultimaMensagemId;
    // Item perguntado agora: o trecho não precisa da palavra do item, só não pode falar de outro item.
    if (perguntado ? deOutroItem(item.id, trecho) && !item.confere(trecho) : !item.confere(trecho)) {
      recusados.push({ item: p.item, motivo: "outro_assunto" });
      continue;
    }
    if (perguntado && item.horario && horariosDe(trecho).length === 0) {
      recusados.push({ item: p.item, motivo: "hora_sem_fonte" });
      continue;
    }
    if (!valorApoiado(item.id, valor, trecho)) {
      recusados.push({ item: p.item, motivo: "valor_sem_apoio" });
      continue;
    }
    if (item.horario) {
      const doTrecho = horasDoItem(item.id, trecho, perguntado);
      const doValor = horariosDe(valor);
      if (doValor.length === 0 || doValor.some((h) => !doTrecho.has(h))) {
        recusados.push({ item: p.item, motivo: "hora_sem_fonte" });
        continue;
      }
    }
    // Item já confirmado: vira mudança a confirmar; o valor confirmado continua valendo até o titular confirmar (B5).
    // Proposta com o mesmo valor do confirmado é ignorada (não trava o "Está certo").
    const proposta = atual[item.id]?.situacao === "CONFIRMADO";
    if (proposta && normaliza(atual[item.id]!.valor ?? "") === normaliza(valor)) continue;
    aceitos.push({ item: item.id, valor, situacao: "INFORMADO", mensagemId: p.mensagemId, trecho: trecho.slice(0, 300), proposta });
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
