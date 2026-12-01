// Conversa de onboarding no banco da loja (onboarding-ia, ticket 05). Toda função recebe o contexto já resolvido pela
// sessão + vínculo (exigirLoja) e confere de novo a elegibilidade: perder o vínculo, trocar de loja ou deixar de ser
// titular no meio da conversa barra a próxima ação. A conversa nunca libera loja, setor nem módulo.
import { Prisma } from "@/generated/tenant/client";
import { prisma } from "@/lib/db";
import { AcessoNegado, type ContextoLoja } from "@/lib/contexto";
import { chamarIa } from "@/lib/ia/chamar";
import { LIMITES } from "@/lib/ia/limites";
import type { Mensagem } from "@/lib/ia/adaptadores";
import { registrarErro } from "@/lib/log";
import { minimizarTexto } from "./minimizar";
import { ABERTURA, devolucaoDoAssunto, falaDeRetomada, FALA_FIM, SAIDA, sistemaDaConversa } from "./roteiro";
import { conferirFatos, confirmaBloco, corrigeBloco, deixaEmAberto, itemPorId, itensDoAssunto, LIMITE_TURNOS, progresso, proximoPasso, type AssuntoId, type Dossie, type Fato, type ItemId, type ProgressoAssunto, type Situacao } from "./dossie";
import { cienciaValida, desviarNoInicio, elegivel, estadoEfetivo, mostrarCartaoNoInicio, mudancaDoAviso, VERSAO_AVISO, VERSAO_ROTEIRO, type EstadoOnboarding } from "./regras";

const ID = "principal";
export const MAX_TENTATIVAS_POR_TURNO = 3;
// Turno que esgotou as tentativas (o fornecedor falhou ou demorou três vezes) pode sair de novo depois deste tempo sem
// nenhuma tentativa: a conversa nunca fica presa para sempre.
export const ESGOTADO_LIBERA_MS = 10 * 60_000;
// Texto bruto acima disto é recusado antes da minimização: as expressões regulares não rodam sobre 1 MB (o limite real da
// mensagem, 2.000 caracteres, vale depois de minimizar).
export const ENTRADA_BRUTA_MAX = 8_000;
const HISTORICO_MAX = 40;
// Limite da mensagem do titular na tela e no servidor: o da camada de IA menos o marcador "M30: " que cada mensagem leva ao
// fornecedor (com folga). Sem isso, 1.996 a 2.000 caracteres viravam uma mensagem que nunca sai.
export const MENSAGEM_MAX_TITULAR = LIMITES.mensagemMaxCaracteres - 10;
// Recusas da camada de IA em que nada chegou ao fornecedor: a tentativa é devolvida (pausa e retomada não gastam turno).
const SEM_CHAMADA = new Set(["indisponivel", "sem_orcamento", "teto_loja", "teto_geral", "ciencia_pendente", "pedido_invalido", "entrada_grande"]);

export type SituacaoOnboarding = {
  elegivel: boolean;
  estado: EstadoOnboarding;
  apresentadaEm: Date | null;
  fornecedorAtual: string | null;
  cienciaOk: boolean;
  mudancaDoAviso: "fornecedor" | "texto" | null;
  desviar: boolean;
  cartaoNoInicio: boolean;
};

async function dadosDaLoja(ctx: ContextoLoja) {
  const [proj, cfg] = await Promise.all([
    prisma.tenantProjection.findUnique({ where: { tenantId: ctx.tenantId }, select: { statusLoja: true, iaHabilitada: true, modulos: true } }),
    prisma.iaConfigProjecao.findUnique({ where: { id: ID }, select: { fornecedor: true } }),
  ]);
  const modulos = Array.isArray(proj?.modulos) ? (proj.modulos as { chave: string; origem: string; estado: string }[]) : [];
  return {
    elegivel: !!proj && elegivel({ papel: ctx.ator.papel, statusLoja: proj.statusLoja, iaHabilitada: proj.iaHabilitada, modulos }),
    fornecedorAtual: cfg?.fornecedor ?? null,
  };
}

export async function situacaoOnboarding(ctx: ContextoLoja): Promise<SituacaoOnboarding> {
  const dados = await dadosDaLoja(ctx);
  const fornecedorAtual = dados.fornecedorAtual;
  let eleg = dados.elegivel;
  // Fora do piloto o banco da loja nem é consultado. Loja habilitada cujo banco ainda não recebeu a migração (o worker
  // migra a cada rodada): conta como fora do piloto até lá, e o Início segue funcionando.
  let linha: Awaited<ReturnType<typeof ctx.db.onboardingConversa.findUnique>> = null;
  if (eleg) {
    try {
      linha = await ctx.db.onboardingConversa.findUnique({ where: { id: ID } });
    } catch {
      eleg = false;
    }
  }
  const estado = estadoEfetivo((linha?.estado as EstadoOnboarding | undefined) ?? null, eleg);
  const ciencia = { versaoAviso: linha?.versaoAviso ?? null, cienciaFornecedor: linha?.cienciaFornecedor ?? null };
  const apresentadaEm = linha?.apresentadaEm ?? null;
  return {
    elegivel: eleg,
    estado,
    apresentadaEm,
    fornecedorAtual,
    cienciaOk: cienciaValida(ciencia, fornecedorAtual),
    mudancaDoAviso: mudancaDoAviso(ciencia, fornecedorAtual),
    // Sem a configuração do Center, nada de desvio: a conversa estaria pausada (o piloto roda só com ela).
    desviar: desviarNoInicio(eleg, estado, apresentadaEm) && !!fornecedorAtual,
    cartaoNoInicio: mostrarCartaoNoInicio(eleg, estado, apresentadaEm),
  };
}

export async function exigirTitularElegivel(ctx: ContextoLoja): Promise<SituacaoOnboarding> {
  const s = await situacaoOnboarding(ctx);
  if (!s.elegivel) throw new AcessoNegado();
  return s;
}

// O Início desviou para a apresentação: não desvia de novo, mesmo se o titular sair sem decidir.
// A apresentação conta como vista só quando a tela do aviso chegou ao navegador (a tela chama isto depois de aparecer)
// ou quando o titular escolhe "Começar" ou "Agora não". O Início só redireciona: marcar ali, antes do redirecionamento,
// deixava o refresh() do login refazer o Início sem o desvio (achado da revisão do 05). Grava a primeira vez só.
export async function marcarApresentada(ctx: ContextoLoja) {
  await exigirTitularElegivel(ctx);
  // createMany com skipDuplicates vira INSERT … ON CONFLICT DO NOTHING: duas chamadas juntas numa loja sem linha não
  // colidem (o upsert com update vazio do Prisma não usa o ON CONFLICT nativo e dava P2002).
  await ctx.db.onboardingConversa.createMany({ data: [{ id: ID, estado: "PENDENTE", apresentadaEm: new Date() }], skipDuplicates: true });
  await ctx.db.onboardingConversa.updateMany({ where: { id: ID, apresentadaEm: null }, data: { apresentadaEm: new Date() } });
}

// "Agora não": volta aos módulos, sem nenhuma chamada. A conversa fica disponível pelo cartão do Início.
export async function adiar(ctx: ContextoLoja) {
  await marcarApresentada(ctx);
}

// "Começar conversa" / "Continuar conversa": registra a ciência (pessoa, data e hora, versão do aviso e o fornecedor
// nomeado) e, na primeira vez, grava a abertura do Panduno (texto fixo do guia de voz, sem chamada).
export async function registrarCiencia(ctx: ContextoLoja) {
  const s = await exigirTitularElegivel(ctx);
  if (!s.fornecedorAtual) throw new AcessoNegado();
  const fornecedor = s.fornecedorAtual;
  await ctx.db.$transaction(async (tx) => {
    const agora = new Date();
    await tx.onboardingConversa.upsert({
      where: { id: ID },
      create: { id: ID, estado: "EM_ANDAMENTO", apresentadaEm: agora, versaoAviso: VERSAO_AVISO, cienciaFornecedor: fornecedor, cienciaEm: agora, cienciaPor: ctx.ator.identityId },
      update: {
        estado: s.estado === "PENDENTE" || s.estado === "DISPENSADO" ? "EM_ANDAMENTO" : s.estado,
        apresentadaEm: s.apresentadaEm ?? agora,
        versaoAviso: VERSAO_AVISO,
        cienciaFornecedor: fornecedor,
        cienciaEm: agora,
        cienciaPor: ctx.ator.identityId,
      },
    });
    await tx.onboardingCiencia.create({ data: { identityId: ctx.ator.identityId, versaoAviso: VERSAO_AVISO, fornecedor } });
    if ((await tx.onboardingMensagem.count()) === 0) {
      for (const [i, texto] of ABERTURA.entries()) {
        await tx.onboardingMensagem.create({ data: { autor: "PANDUNO", texto, criadoEm: new Date(agora.getTime() + i) } });
      }
      // A abertura termina perguntando como é a loja.
      await tx.onboardingConversa.update({ where: { id: ID }, data: { itemEmPergunta: "tipo_operacao" } });
    }
  });
  await ctx.db.auditTrail.create({ data: { atorId: ctx.ator.identityId, acao: "onboarding.ciencia", entidade: "onboarding", detalhe: { versaoAviso: VERSAO_AVISO, fornecedor } } });
}

// chave: a chave do turno da mensagem do titular (aleatória, gerada pela própria tela), para reenviar a que ficou sem resposta.
// liberaEmSegundos: só na mensagem do titular com o turno esgotado; quanto falta para uma nova tentativa ser aceita
// (0 = já pode). Calculado com a hora do banco.
// retomada: a fala de "Que bom te ver de novo" (a tela põe o separador "Hoje, você voltou" antes dela).
export type MensagemTela = { id: string; autor: "TITULAR" | "PANDUNO"; texto: string; criadoEm: string; respondida: boolean; chave: string | null; liberaEmSegundos: number | null; retomada: boolean };

// Turnos esgotados e parados (nenhuma tentativa em curso), com o tempo que falta para liberar, pela hora do banco: a hora
// gravada pelo now() do banco nunca é comparada com o relógio do Node (o fuso do banco não muda o resultado).
async function esgotados(db: ContextoLoja["db"], id?: string): Promise<Map<string, number>> {
  const linhas = await db.$queryRaw<{ id: string; libera: number }[]>`
    SELECT id, CASE WHEN "processandoAte" IS NULL THEN 0
           ELSE GREATEST(0, CEIL(EXTRACT(EPOCH FROM ("processandoAte" + make_interval(secs => ${ESGOTADO_LIBERA_MS / 1000}) - now()))))::int END AS libera
      FROM "OnboardingMensagem"
     WHERE autor = 'TITULAR' AND tentativas >= ${MAX_TENTATIVAS_POR_TURNO} AND ("processandoAte" IS NULL OR "processandoAte" <= now())
       AND (${id ?? null}::text IS NULL OR id = ${id ?? null}::text)`;
  return new Map(linhas.map((l) => [l.id, Number(l.libera)]));
}

export async function listarMensagens(ctx: ContextoLoja): Promise<MensagemTela[]> {
  await exigirTitularElegivel(ctx);
  const [ms, parados] = await Promise.all([ctx.db.onboardingMensagem.findMany({ orderBy: [{ criadoEm: "asc" }, { id: "asc" }] }), esgotados(ctx.db)]);
  const respondidas = new Set(ms.map((m) => m.respostaDe).filter(Boolean));
  const doPanduno = new Set(ms.filter((m) => m.autor === "PANDUNO").map((m) => m.id));
  return ms.map((m) => {
    const respondida = m.autor !== "TITULAR" || respondidas.has(m.id);
    // A retomada gravada responde à última fala do Panduno de antes da pausa.
    const retomada = m.autor === "PANDUNO" && !!m.respostaDe && doPanduno.has(m.respostaDe);
    return { id: m.id, autor: m.autor as "TITULAR" | "PANDUNO", texto: m.texto, criadoEm: m.criadoEm.toISOString(), respondida, chave: m.chaveTurno, liberaEmSegundos: respondida ? null : (parados.get(m.id) ?? null), retomada };
  });
}

async function nomesDaEquipe(tenantId: string): Promise<string[]> {
  const vs = await prisma.tenantMembership.findMany({ where: { tenantId }, select: { identity: { select: { name: true } } } });
  return vs.map((v) => v.identity.name).filter(Boolean);
}

// Histórico no formato da interface de IA: começa no titular (alguns fornecedores exigem) e junta mensagens seguidas do
// mesmo autor. A abertura do Panduno vai no roteiro do sistema.
// O histórico que vai numa chamada: as últimas trocas que cabem no limite de contexto do 04, começando sempre no titular.
export function historicoQueCabe(sistema: string, historico: Mensagem[]): Mensagem[] {
  // Mensagens seguidas do titular chegam juntas: se o bloco passar do limite da camada, ficam só as mais recentes dele.
  const caber = (m: Mensagem): Mensagem => {
    if (m.papel !== "user" || m.texto.length <= LIMITES.mensagemMaxCaracteres) return m;
    const partes = m.texto.split("\n\n");
    while (partes.length > 1 && partes.join("\n\n").length > LIMITES.mensagemMaxCaracteres) partes.shift();
    return { ...m, texto: partes.join("\n\n").slice(-LIMITES.mensagemMaxCaracteres) };
  };
  let h = historico.slice(-HISTORICO_MAX).map(caber);
  const tamanho = () => sistema.length + h.reduce((n, m) => n + m.texto.length, 0);
  while (h.length > 1 && (h[0].papel !== "user" || tamanho() > LIMITES.contextoMaxCaracteres)) h = h.slice(1);
  return h;
}

export function historicoParaIa(ms: { autor: string; texto: string }[]): Mensagem[] {
  const saida: Mensagem[] = [];
  for (const m of ms) {
    const papel = m.autor === "TITULAR" ? "user" : "assistant";
    if (saida.length === 0 && papel === "assistant") continue;
    const ultima = saida[saida.length - 1];
    if (ultima && ultima.papel === papel) ultima.texto += `\n\n${m.texto}`;
    else saida.push({ papel, texto: m.texto });
  }
  return saida;
}

export type ResultadoEnvio =
  | { ok: true }
  | { ok: false; motivo: "vazia" | "grande" | "ciencia" | "pausada" | "demora" | "falhou" | "em_andamento" | "limite" | "concluida" }
  | { ok: false; motivo: "tentativas_esgotadas"; liberaEmSegundos: number };

export async function lerDossie(db: ContextoLoja["db"]): Promise<Dossie> {
  const fs = await db.onboardingFato.findMany();
  const d: Dossie = {};
  for (const f of fs) {
    if (itemPorId(f.item)) d[f.item as ItemId] = { item: f.item as ItemId, valor: f.valor, situacao: f.situacao as Situacao, mensagemId: f.mensagemId, trecho: f.trecho, valorProposto: f.valorProposto };
  }
  return d;
}

export type EstadoDaConversa = { progresso: ProgressoAssunto[]; conferindo: boolean; limite: boolean; fim: boolean; turnos: number };

export async function estadoDaConversa(ctx: ContextoLoja): Promise<EstadoDaConversa> {
  await exigirTitularElegivel(ctx);
  const [d, conversa, turnos] = await Promise.all([lerDossie(ctx.db), ctx.db.onboardingConversa.findUnique({ where: { id: ID } }), ctx.db.onboardingMensagem.count({ where: { autor: "TITULAR" } })]);
  return { progresso: progresso(d), conferindo: !!conversa?.blocoEmConferencia, limite: turnos >= LIMITE_TURNOS, fim: proximoPasso(d).tipo === "fim", turnos };
}

// Aplica ao dossiê o que a própria mensagem do titular decide, antes da IA: confirmar ou corrigir o assunto devolvido e
// deixar em aberto o item perguntado ("não sei", "prefiro não dizer", "depois").
async function aplicarRespostaDireta(db: ContextoLoja["db"], texto: string): Promise<AssuntoId | null> {
  const c = await db.onboardingConversa.findUniqueOrThrow({ where: { id: ID } });
  if (c.blocoEmConferencia) {
    const assunto = c.blocoEmConferencia as AssuntoId;
    if (confirmaBloco(texto)) {
      const ids = itensDoAssunto(assunto).map((i) => i.id);
      await db.onboardingFato.updateMany({ where: { item: { in: ids }, situacao: "INFORMADO" }, data: { situacao: "CONFIRMADO" } });
      await db.onboardingConversa.update({ where: { id: ID }, data: { blocoEmConferencia: null } });
      return null;
    }
    await db.onboardingConversa.update({ where: { id: ID }, data: { blocoEmConferencia: null } });
    if (corrigeBloco(texto)) return assunto;
  }
  if (c.itemEmPergunta && itemPorId(c.itemEmPergunta) && deixaEmAberto(texto)) {
    await db.onboardingFato.upsert({
      where: { item: c.itemEmPergunta },
      create: { item: c.itemEmPergunta, situacao: "NAO_INFORMADO" },
      update: { situacao: "NAO_INFORMADO", valor: null, mensagemId: null, trecho: null },
    });
  }
  return null;
}

async function gravarFatos(db: ContextoLoja["db"], fatos: Fato[]) {
  for (const f of fatos) {
    // Fato confirmado não é sobrescrito pela conversa: a nova versão fica como mudança a confirmar, com a prova dela.
    if (f.proposta) {
      await db.onboardingFato.update({ where: { item: f.item }, data: { valorProposto: f.valor, trechoProposto: f.trecho, mensagemIdProposto: f.mensagemId } });
      continue;
    }
    await db.onboardingFato.upsert({
      where: { item: f.item },
      create: { item: f.item, valor: f.valor, situacao: "INFORMADO", mensagemId: f.mensagemId, trecho: f.trecho },
      update: { valor: f.valor, situacao: "INFORMADO", mensagemId: f.mensagemId, trecho: f.trecho },
    });
  }
}

// Envia um turno. chaveTurno vem do navegador (um por mensagem digitada): duas abas, toque duplo ou a rede que caiu e
// voltou gravam a mensagem uma vez e geram no máximo uma resposta.
export async function enviarMensagem(ctx: ContextoLoja, textoBruto: string, chaveTurno: string): Promise<ResultadoEnvio> {
  const s = await exigirTitularElegivel(ctx);
  // Concluída: a conversa fechou e o excedente foi apagado (aviso A0). Nada é gravado, nem por turno repetido ou aba antiga.
  if (s.estado === "CONCLUIDO") return { ok: false, motivo: "concluida" };
  // Sem nenhuma ciência ainda, nada é gravado (a conversa nem começou).
  if (!s.cienciaOk && !s.mudancaDoAviso) return { ok: false, motivo: "ciencia" };
  if (!/^[A-Za-z0-9-]{8,64}$/.test(chaveTurno)) return { ok: false, motivo: "falhou" };
  if (typeof textoBruto !== "string" || textoBruto.length > ENTRADA_BRUTA_MAX) return { ok: false, motivo: "grande" };
  // Caracteres de controle (byte nulo incluído) saem antes de gravar; quebra de linha e tabulação ficam.
  const limpo = textoBruto.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  const texto = minimizarTexto(limpo, await nomesDaEquipe(ctx.tenantId));
  if (!texto) return { ok: false, motivo: "vazia" };
  if (texto.length > MENSAGEM_MAX_TITULAR) return { ok: false, motivo: "grande" };

  let msg = await ctx.db.onboardingMensagem.findUnique({ where: { chaveTurno } });
  if (!msg) {
    // Limite de turnos por levantamento (B8): a mensagem que passaria do limite não é gravada nem enviada.
    if ((await ctx.db.onboardingMensagem.count({ where: { autor: "TITULAR" } })) >= LIMITE_TURNOS) return { ok: false, motivo: "limite" };
    // Voltou depois de horas: a fala de retomada que a tela mostrou é gravada agora, antes da resposta (uma vez só).
    await gravarRetomadaSeDevida(ctx.db, new Date());
    try {
      msg = await ctx.db.onboardingMensagem.create({ data: { autor: "TITULAR", texto, identityId: ctx.ator.identityId, chaveTurno } });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
      msg = await ctx.db.onboardingMensagem.findUniqueOrThrow({ where: { chaveTurno } });
    }
  }
  if (await ctx.db.onboardingMensagem.findUnique({ where: { respostaDe: msg.id }, select: { id: true } })) return { ok: true };
  // Aviso mudou (texto ou fornecedor): a mensagem fica guardada, mas nada sai antes da nova ciência. Depois dela, a tela
  // mostra a mensagem com "Tentar de novo".
  if (!s.cienciaOk) return { ok: false, motivo: "ciencia" };

  // Só um processamento por vez para a mesma mensagem, com novas tentativas limitadas. Ao fim de cada tentativa,
  // processandoAte guarda quando ela terminou: esgotado, o turno volta a poder sair depois de ESGOTADO_LIBERA_MS. A conta
  // continua subindo (a chave de idempotência da IA leva o número da tentativa e não pode se repetir). Turno que já tem
  // resposta não é reivindicado de novo (reenvio que chega no instante em que o primeiro termina).
  const reivindicada = await ctx.db.$queryRaw<{ tentativas: number }[]>`
    UPDATE "OnboardingMensagem" m SET "processandoAte" = now() + interval '90 seconds', tentativas = m.tentativas + 1
     WHERE m.id = ${msg.id} AND (m."processandoAte" IS NULL OR m."processandoAte" < now())
       AND (m.tentativas < ${MAX_TENTATIVAS_POR_TURNO} OR m."processandoAte" IS NULL OR m."processandoAte" < now() - make_interval(secs => ${ESGOTADO_LIBERA_MS / 1000}))
       AND NOT EXISTS (SELECT 1 FROM "OnboardingMensagem" r WHERE r."respostaDe" = m.id)
     RETURNING m.tentativas AS tentativas`;
  if (reivindicada.length === 0) {
    if (await ctx.db.onboardingMensagem.findUnique({ where: { respostaDe: msg.id }, select: { id: true } })) return { ok: true };
    const libera = (await esgotados(ctx.db, msg.id)).get(msg.id);
    return libera === undefined ? { ok: false, motivo: "em_andamento" } : { ok: false, motivo: "tentativas_esgotadas", liberaEmSegundos: libera };
  }

  try {
    // Na primeira tentativa, a própria mensagem decide o que é direto (confirmar, corrigir, deixar em aberto).
    const corrigindo = reivindicada[0].tentativas === 1 ? await aplicarRespostaDireta(ctx.db, texto) : null;
    const dossieAntes = await lerDossie(ctx.db);
    const passoAntes = proximoPasso(dossieAntes);

    const anteriores = await ctx.db.onboardingMensagem.findMany({ where: { criadoEm: { lte: msg.criadoEm } }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true, autor: true, texto: true } });
    // As mensagens do titular vão marcadas (M1, M2...) para a IA citar a fonte de cada fato; o código traduz de volta.
    const rotulo = new Map<string, string>();
    const doTitular = new Map<string, string>();
    for (const m of anteriores) {
      if (m.autor !== "TITULAR") continue;
      const r = `M${rotulo.size + 1}`;
      rotulo.set(r, m.id);
      doTitular.set(m.id, m.texto);
    }
    const marcadas = anteriores.map((m) => (m.autor === "TITULAR" ? { autor: m.autor, texto: `${[...rotulo].find(([, id]) => id === m.id)![0]}: ${m.texto}` } : m));

    const conversa = await ctx.db.onboardingConversa.findUniqueOrThrow({ where: { id: ID } });
    const sistema = sistemaDaConversa(dossieAntes, passoAntes, corrigindo);
    const r = await chamarIa({
      tenantId: ctx.tenantId,
      identityId: ctx.ator.identityId,
      funcao: "onboarding",
      versaoRoteiro: VERSAO_ROTEIRO,
      chaveIdempotencia: `${ctx.tenantId}:${msg.id}:${reivindicada[0].tentativas}`,
      cienciaFornecedor: conversa.cienciaFornecedor,
      sistema,
      mensagens: historicoQueCabe(sistema, historicoParaIa(marcadas)),
      esquema: SAIDA,
    });
    if (!r.ok) {
      const t = r.motivo.tipo;
      if (SEM_CHAMADA.has(t)) await ctx.db.$executeRaw`UPDATE "OnboardingMensagem" SET tentativas = GREATEST(tentativas - 1, 0) WHERE id = ${msg.id}`;
      if (t === "ciencia_pendente") return { ok: false, motivo: "ciencia" };
      if (t === "indisponivel" || t === "sem_orcamento" || t === "teto_loja" || t === "teto_geral") return { ok: false, motivo: "pausada" };
      if (t === "demora") return { ok: false, motivo: "demora" };
      if (t === "duplicado") return { ok: false, motivo: "em_andamento" };
      return { ok: false, motivo: "falhou" };
    }

    // O código decide o que vale: só fatos com trecho literal da mensagem citada e do assunto certo.
    const propostas = r.dados.fatos.map((f) => ({ item: f.item, valor: f.valor, mensagemId: rotulo.get(f.mensagem.trim().toUpperCase()) ?? "", trecho: f.trecho }));
    const { aceitos, recusados } = conferirFatos(propostas, doTitular, dossieAntes, { itemPerguntado: conversa.itemEmPergunta, ultimaMensagemId: msg.id });
    // Fatos recusados ficam registrados só com o item e o motivo, sem texto, para medir a taxa por fornecedor.
    if (recusados.length > 0) {
      const recusas = recusados.map((x) => ({ item: itemPorId(x.item) ? x.item : "desconhecido", motivo: x.motivo }));
      await ctx.db.auditTrail.create({ data: { atorId: ctx.ator.identityId, acao: "onboarding.fatos_recusados", entidade: "onboarding", detalhe: { fornecedor: r.fornecedor, modelo: r.modelo, recusas } } }).catch(() => undefined);
    }
    await gravarFatos(ctx.db, aceitos);
    const itemPerguntado = conversa.itemEmPergunta;
    if (itemPerguntado && r.dados.emAberto.includes(itemPerguntado) && !aceitos.some((f) => f.item === itemPerguntado) && dossieAntes[itemPerguntado as ItemId]?.situacao !== "CONFIRMADO") {
      await ctx.db.onboardingFato.upsert({ where: { item: itemPerguntado }, create: { item: itemPerguntado, situacao: "NAO_INFORMADO" }, update: { situacao: "NAO_INFORMADO", valor: null, mensagemId: null, trecho: null } });
    }

    // A próxima fala sai do dossiê já atualizado. A devolução do assunto e o fim são textos do código.
    const dossie = await lerDossie(ctx.db);
    const passo = corrigindo ? passoAntes : proximoPasso(dossie);
    let fala = r.dados.resposta;
    if (!corrigindo && passo.tipo === "conferir") fala = devolucaoDoAssunto(passo.assunto, dossie);
    if (!corrigindo && passo.tipo === "fim") fala = FALA_FIM;
    await ctx.db.onboardingConversa.update({
      where: { id: ID },
      data: { blocoEmConferencia: !corrigindo && passo.tipo === "conferir" ? passo.assunto : null, itemEmPergunta: passo.tipo === "perguntar" ? passo.item : null },
    });
    try {
      await ctx.db.onboardingMensagem.create({ data: { autor: "PANDUNO", texto: fala.trim(), respostaDe: msg.id, modelo: r.modelo, versaoRoteiro: r.versaoRoteiro } });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    }
    return { ok: true };
  } catch (e) {
    registrarErro(`[onboarding] turno da loja ${ctx.tenantId} falhou:`, e);
    return { ok: false, motivo: "falhou" };
  } finally {
    await ctx.db.$executeRaw`UPDATE "OnboardingMensagem" SET "processandoAte" = now() WHERE id = ${msg.id}`.catch(() => undefined);
  }
}

// Retomada (A1): quem volta depois de um tempo vê a fala de retomada do guia de voz, com a próxima pergunta. Texto fixo,
// sem chamada; uma vez por volta.
export const RETOMADA_DEPOIS_MS = 2 * 60 * 60_000;
// A retomada só é calculada ao abrir a tela (nada grava na renderização: seis aberturas juntas não geram seis falas).
// Ela é gravada uma vez, quando o titular responde (gravarRetomadaSeDevida, dentro do enviarMensagem).
async function retomadaDevida(db: ContextoLoja["db"], agora: Date) {
  const ultima = await db.onboardingMensagem.findFirst({ orderBy: [{ criadoEm: "desc" }, { id: "desc" }] });
  if (!ultima || ultima.autor !== "PANDUNO" || agora.getTime() - ultima.criadoEm.getTime() < RETOMADA_DEPOIS_MS) return null;
  const passo = proximoPasso(await lerDossie(db));
  if (passo.tipo === "fim") return null;
  return { ultima, passo, texto: falaDeRetomada(passo) };
}

// A fala de retomada que a tela mostra agora, sem gravar nada. null = não é retomada.
export async function retomadaParaMostrar(ctx: ContextoLoja, agora: Date = new Date()): Promise<string | null> {
  await exigirTitularElegivel(ctx);
  return (await retomadaDevida(ctx.db, agora))?.texto ?? null;
}

// Grava a fala de retomada antes da resposta do titular. "respostaDe" (único) aponta para a última fala de antes da
// pausa, então duas abas ou um reenvio nunca gravam duas retomadas.
async function gravarRetomadaSeDevida(db: ContextoLoja["db"], agora: Date) {
  const r = await retomadaDevida(db, agora);
  if (!r) return;
  try {
    await db.onboardingMensagem.create({ data: { autor: "PANDUNO", texto: r.texto, respostaDe: r.ultima.id, criadoEm: new Date(agora.getTime() - 1) } });
  } catch (e) {
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
    return;
  }
  await db.onboardingConversa.update({ where: { id: ID }, data: { itemEmPergunta: r.passo.tipo === "perguntar" ? r.passo.item : null, blocoEmConferencia: r.passo.tipo === "conferir" ? r.passo.assunto : null } });
}
