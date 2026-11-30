// Resultado do onboarding (onboarding-ia, ticket 08): no máximo uma sugestão, do template "Abertura de caixa", e de zero
// a cinco pontos de atenção de um catálogo fechado. Tudo em código, só a partir do dossiê CONFIRMADO: nada é inventado,
// nada é criado na loja (o rascunho é da fatia B). Puro: nada aqui toca banco nem rede.
import { horariosDe, semAcento, type Dossie, type ItemId, semArtigoInicial } from "./dossie";

// Templates editoriais. Só entram os aprovados pelo dono do Panduno (decisão do usuário): template novo ou alterado
// precisa da aprovação dele antes de chegar a cliente, e a marca abaixo só muda com essa aprovação registrada no PR.
export type Template = { id: "abertura_caixa"; nome: string; versao: number; aprovado: { por: string; em: string } | null; itens: readonly string[] };

export const TEMPLATES: readonly Template[] = [
  {
    id: "abertura_caixa",
    nome: "Abertura de caixa",
    versao: 1,
    // Aprovado pelo usuário em 2026-11-30, como está ("Aprovar como está (Recomendado)"): tracker/onboarding-ia/
    // decisoes-do-usuario.md, seção "Aprovação do modelo "Abertura de caixa", versão 1 (2026-11-30)". Vale para esta versão
    // com exatamente estes 5 itens e só na Loja Modelo; mudar item ou texto sobe a versão e pede nova aprovação.
    aprovado: { por: "dono do Panduno", em: "2026-11-30" },
    itens: ["Fundo de troco contado", "Maquininha ligada e com papel", "Notas e moedas pequenas suficientes", "Gaveta conferida", "Caixa aberto no sistema"],
  },
];

// Só vale com quem aprovou e uma data válida (AAAA-MM-DD): marca vazia ou improvisada não conta.
const aprovacaoValida = (a: Template["aprovado"]) => !!a && a.por.trim().length >= 3 && /^\d{4}-\d{2}-\d{2}$/.test(a.em) && !Number.isNaN(Date.parse(a.em));
export const templateAprovado = (ts: readonly Template[] = TEMPLATES) => ts.find((t) => t.id === "abertura_caixa" && aprovacaoValida(t.aprovado)) ?? null;

const minutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const hhmm = (m: number) => `${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const horaLegivel = (h: string) => (h.endsWith(":00") ? `${Number(h.slice(0, 2))}h` : `${Number(h.slice(0, 2))}h${h.slice(3)}`);

// Janela [início, fim) em minutos do dia; fim menor que o início = vira a meia-noite.
type Janela = { ini: number; fim: number };
function janelaDe(valor: string | null | undefined): Janela | null {
  const hs = horariosDe(valor ?? "");
  if (hs.length < 2) return null;
  return { ini: minutos(hs[0]), fim: minutos(hs[1]) };
}
const dentro = (m: number, j: Janela) => (j.ini <= j.fim ? m >= j.ini && m < j.fim : m >= j.ini || m < j.fim);

// Pico: com dois horários, a janela entre eles. Com um só, "até" fecha a janela nele (desde a abertura da loja) e o resto
// ("depois das 18h", "a partir das 18h", "começa às 18h", "18h") abre nele até o fim do atendimento (ou a meia-noite).
// Sem hora ("na hora do almoço"), não há o que comparar.
function janelaDoPico(valor: string | null | undefined, atendimento: Janela | null): Janela | null {
  const hs = horariosDe(valor ?? "");
  if (hs.length >= 2) return { ini: minutos(hs[0]), fim: minutos(hs[1]) };
  if (hs.length === 0) return null;
  const h = minutos(hs[0]);
  // "até as 18h" e "antes das 12h" fecham na hora; "das 18h até fechar" abre nela (a palavra vem depois da hora).
  const t = semAcento(valor ?? "");
  const ate = t.search(/\b(ate|antes)\b/);
  if (ate >= 0 && /\d|meio|meia/.test(t.slice(ate)) && !/\d|meio|meia/.test(t.slice(0, ate))) return { ini: atendimento?.ini ?? 0, fim: h };
  return { ini: h, fim: atendimento?.fim ?? 0 };
}

// Presença da equipe: da chegada até o fim do atendimento (ou 16 h depois), virando a meia-noite; sem chegada, o atendimento.
function janelaDePresenca(chegada: string | undefined, atendimento: Janela | null): Janela | null {
  if (!chegada) return atendimento;
  return { ini: minutos(chegada), fim: atendimento ? atendimento.fim : (minutos(chegada) + 16 * 60) % 1440 };
}

const confirmado = (d: Dossie, id: ItemId) => (d[id]?.situacao === "CONFIRMADO" && d[id]!.valor ? d[id]! : null);
const negativo = (v: string) => /^(nao|não|n)\b|nao tem|não tem|sem caixa/.test(semAcento(v));

export type Motivo = { texto: string; trecho: string; daCorrecao: boolean };

export type Sugestao =
  | { tipo: "completa"; template: Template; praca: string; dias: string; hora: string; funcao: string; motivo: Motivo }
  // campos: o que já está pronto no cartão (null = não informado), para o titular ver o único dado que falta.
  | { tipo: "lacuna"; template: Template; faltando: ItemId[]; campos: { praca: string | null; dias: string | null; hora: string | null; funcao: string | null } }
  | { tipo: "conflito"; template: Template; causa: "pico" | "presenca"; pergunta: string }
  | { tipo: "sem_modelo" }
  | { tipo: "nao_aplica" };

// Rótulo de cada dado essencial, para "Faltou saber {dado}".
export const DADO_ESSENCIAL: Partial<Record<ItemId | "fuso", string>> = {
  tem_caixa: "se há abertura de caixa",
  praca_caixa: "onde fica o caixa",
  funcao_caixa: "quem abre o caixa",
  dias_funcionamento: "os dias",
  horario_abertura_caixa: "o horário de abertura do caixa",
};

// Exige: template aprovado, abertura de caixa confirmada, praça, função, dias, hora local confirmada e fuso conhecido.
// Confere o pico e a presença da equipe. Nunca usa a chegada da equipe, a produção nem outra hora como hora do caixa.
export function avaliarSugestao(d: Dossie, fuso: string | null, templates: readonly Template[] = TEMPLATES): Sugestao {
  const caixa = confirmado(d, "tem_caixa");
  if (caixa && negativo(caixa.valor!)) return { tipo: "nao_aplica" };
  const template = templateAprovado(templates);
  if (!template) return { tipo: "sem_modelo" };
  if (!caixa && !confirmado(d, "horario_abertura_caixa")) {
    // Sem nenhum sinal de caixa no relato: não há o que sugerir (chegada, produção ou estoque sozinhos não bastam).
    if (d.tem_caixa?.situacao !== "NAO_INFORMADO") return { tipo: "nao_aplica" };
  }
  const faltando = (["tem_caixa", "praca_caixa", "funcao_caixa", "dias_funcionamento", "horario_abertura_caixa"] as ItemId[]).filter((id) => !confirmado(d, id));
  const horaCaixa = confirmado(d, "horario_abertura_caixa");
  const hora = horaCaixa ? horariosDe(horaCaixa.valor!)[0] : undefined;
  if (horaCaixa && !hora && !faltando.includes("horario_abertura_caixa")) faltando.push("horario_abertura_caixa");
  if (faltando.length > 0 || !fuso) {
    const tela = (id: ItemId) => { const f = confirmado(d, id); return f ? semArtigoInicial(f.valor!) : null; };
    const campos = { praca: tela("praca_caixa"), dias: tela("dias_funcionamento"), hora: hora ?? null, funcao: tela("funcao_caixa") };
    return { tipo: "lacuna", template, faltando, campos };
  }

  const m = minutos(hora!);
  const atendimento = janelaDe(confirmado(d, "horario_atendimento")?.valor);
  const pico = janelaDoPico(confirmado(d, "pico")?.valor, atendimento);
  if (pico && dentro(m, pico)) {
    return {
      tipo: "conflito",
      template,
      causa: "pico",
      pergunta: `Você contou que o pico começa às ${horaLegivel(hhmm(pico.ini))} e que o caixa abre às ${horaLegivel(hora!)}, já no meio do movimento. Em que horário dá para abrir o caixa com calma?`,
    };
  }
  // Presença: o caixa não abre antes de chegar alguém, nem depois de a loja fechar.
  const chegada = horariosDe(confirmado(d, "chegada_equipe")?.valor ?? "")[0];
  const presenca = janelaDePresenca(chegada, atendimento);
  if (presenca && !dentro(m, presenca)) {
    return {
      tipo: "conflito",
      template,
      causa: "presenca",
      pergunta: `Você contou que o caixa abre às ${horaLegivel(hora!)}, mas nessa hora ainda não tem ninguém da equipe na loja. Em que horário a pessoa que abre o caixa já está lá?`,
    };
  }
  const funcao = confirmado(d, "funcao_caixa")!;
  const daCorrecao = horaCaixa!.mensagemId === "correcao";
  return {
    tipo: "completa",
    template,
    // Na tela, sem artigo nem preposição no começo (especificação A4), como no resumo.
    praca: semArtigoInicial(confirmado(d, "praca_caixa")!.valor!),
    dias: semArtigoInicial(confirmado(d, "dias_funcionamento")!.valor!),
    hora: hora!,
    funcao: semArtigoInicial(funcao.valor!),
    motivo: {
      texto: daCorrecao ? `Porque você corrigiu o horário: o caixa abre às ${horaLegivel(hora!)}.` : `Porque você contou que o caixa abre às ${horaLegivel(hora!)}.`,
      trecho: horaCaixa!.trecho ?? horaCaixa!.valor!,
      daCorrecao,
    },
  };
}

// Pontos de atenção: catálogo fechado. Cada regra só dispara com fatos confirmados e cita o trecho que a sustenta.
// Forma do guia de voz (seção 7): o que você contou → o que pode complicar → o que conferir. Sem promessa nem diagnóstico.
export type Ponto = { regra: string; texto: string; trecho: string };

export function pontosDeAtencao(d: Dossie): Ponto[] {
  const pontos: Ponto[] = [];
  const horaCaixa = confirmado(d, "horario_abertura_caixa");
  const hora = horaCaixa ? horariosDe(horaCaixa.valor!)[0] : undefined;
  const pico = confirmado(d, "pico");
  const atendimento = confirmado(d, "horario_atendimento");
  const jAtend = janelaDe(atendimento?.valor);
  const jPico = janelaDoPico(pico?.valor, jAtend);
  if (hora && jPico && dentro(minutos(hora), jPico)) {
    pontos.push({
      regra: "caixa_no_pico",
      texto: `Você contou que o caixa abre às ${horaLegivel(hora)}, dentro do horário de pico. Abrir o caixa no meio do movimento pode atrasar os primeiros pedidos. Vale conferir se dá para abrir antes de o movimento começar.`,
      trecho: horaCaixa!.trecho ?? horaCaixa!.valor!,
    });
  }
  const chegada = confirmado(d, "chegada_equipe");
  const hChegada = horariosDe(chegada?.valor ?? "")[0];
  if (hChegada && jAtend) {
    const folga = (jAtend.ini - minutos(hChegada) + 1440) % 1440;
    if (folga >= 120 && folga <= 8 * 60) {
      pontos.push({
        regra: "chegada_cedo",
        texto: `Você contou que a equipe chega às ${horaLegivel(hChegada)} e a loja abre às ${horaLegivel(hhmm(jAtend.ini))}. Se a conferência da abertura ficar para a última hora, ela pode atrasar a primeira venda. Vale aproveitar esse tempo para conferir tudo com calma.`,
        trecho: chegada!.trecho ?? chegada!.valor!,
      });
    }
  }
  // A mesma janela de presença do cartão (vira a meia-noite): o ponto nunca contradiz a sugestão.
  const presenca = janelaDePresenca(hChegada, jAtend);
  if (hora && hChegada && presenca && !dentro(minutos(hora), presenca) && !(jPico && dentro(minutos(hora), jPico))) {
    pontos.push({
      regra: "caixa_antes_da_equipe",
      texto: `Você contou que o caixa abre às ${horaLegivel(hora)} e a equipe chega às ${horaLegivel(hChegada)}. Se ninguém estiver lá na hora, a abertura fica para depois. Vale conferir quem já está na loja nesse horário.`,
      trecho: horaCaixa!.trecho ?? horaCaixa!.valor!,
    });
  }
  const caixa = confirmado(d, "tem_caixa");
  if (caixa && !negativo(caixa.valor!) && d.funcao_caixa?.situacao === "NAO_INFORMADO") {
    pontos.push({
      regra: "caixa_sem_responsavel",
      texto: "Você contou que há abertura de caixa, mas ainda não ficou claro quem faz. Sem alguém definido, a abertura pode ficar sem dono em dia corrido. Quando definir, vale anotar quem abre.",
      trecho: caixa.trecho ?? caixa.valor!,
    });
  }
  return pontos.slice(0, 5);
}

// Palavras que não entram em ponto de atenção nem em sugestão (guia de voz, seções 7 e 9).
export const PROIBIDAS = /\b(errad[oa]s?|problema grave|irregular|falha|voce deveria|obrigatori[oa]|lucro|perdas?|vigilancia|sanitari[oa]|garante|diagnostico|auditoria)\b/;
