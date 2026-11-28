import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizarDecimal, compararDecimais } from "../src/lib/checklists/decimal";
import { vereditoDeFotos } from "../src/lib/checklists/fotos";
import { avaliarItem, pendenciaDeEnvio, validarEntrada, type Validacao } from "../src/lib/checklists/avaliar";
import type { Resposta } from "../src/lib/checklists/tipos";
import { cumprimentoNoPrazo, porcentagem, resumirExecucao, type ItemResumo } from "../src/lib/checklists/resumo";
import { enviadaComAtraso, estaAtrasada, prazoPadraoDeCorrecao, situacaoVisivel, TransicaoInvalida, transicionar } from "../src/lib/checklists/execucao";
import { AcaoInvalida, faltaOutroRevisor, podeConferir, transicionarAcao, validarEnvioDeCorrecao } from "../src/lib/checklists/acao";
import { civilParaInstante, gerarOcorrencias, horaLocal, proximasOcorrencias, restante, type RegraAgenda } from "../src/lib/checklists/tempo";
import { ImagemInvalida, limparImagem } from "../src/lib/storage/imagem";

const resp = (v: Validacao): Resposta => {
  assert.equal(v.ok, true);
  return (v as { ok: true; resposta: Resposta }).resposta;
};

// ---- CHK-024 (PRD seção 11): o cenário que a demonstração precisa provar ----
const chk024: ItemResumo[] = [
  { id: "geladeira", obrigatorio: true, aplicavel: true, critico: true, veredito: "FAILED" },
  { id: "bancada", obrigatorio: true, aplicavel: true, critico: false, veredito: "PASSED" },
  { id: "etiquetas", obrigatorio: true, aplicavel: true, critico: false, veredito: "INCONCLUSIVE" },
  { id: "estoque", obrigatorio: true, aplicavel: true, critico: false, veredito: "PASSED" },
];

test("CHK-024: 4/4 respondidos, 2/4 aprovados, 50%, 1 inconclusivo, 1 pendência crítica, revisão aberta", () => {
  const r = resumirExecucao(chk024);
  assert.equal(r.respondidos, 4);
  assert.equal(r.obrigatorios, 4);
  assert.equal(r.aprovados, 2);
  assert.equal(r.aprovacaoBps, 5000);
  assert.equal(porcentagem(r.aprovacaoBps), "50%");
  assert.equal(r.inconclusivos, 1);
  assert.equal(r.pendenciasCriticas, 1);
  assert.equal(r.fechamentoDocumental, false);
});

test("sem obrigatório aplicável a aprovação é N/A, nunca 100%; item inaplicável sai da conta", () => {
  const r = resumirExecucao([{ id: "a", obrigatorio: false, aplicavel: true, critico: false, veredito: "PASSED" }, { id: "b", obrigatorio: true, aplicavel: false, critico: false, veredito: "MISSING" }]);
  assert.equal(r.aprovacaoBps, null);
  assert.equal(porcentagem(r.aprovacaoBps), "N/A");
  assert.equal(r.fechamentoDocumental, false);
  assert.throws(() => resumirExecucao([chk024[0], chk024[0]]), /duplicado/);
});

test("correção verificada tira a pendência crítica atual e preserva o resultado original", () => {
  const verificada = chk024.map((i) => (i.id === "geladeira" ? { ...i, correcaoVerificada: true, encaminhado: true } : i));
  const r = resumirExecucao(verificada);
  assert.equal(r.pendenciasCriticas, 0);
  assert.equal(r.criticoNaoAprovado, true, "o resultado original continua acessível");
  assert.equal(r.aprovados, 2);
  assert.equal(r.aprovacaoBps, 5000);
});

test("fechamento documental: falha só fecha com encaminhamento, e sem inconclusivo nem ausência", () => {
  const fechavel: ItemResumo[] = [
    { id: "a", obrigatorio: true, aplicavel: true, critico: true, veredito: "FAILED", encaminhado: true },
    { id: "b", obrigatorio: true, aplicavel: true, critico: false, veredito: "PASSED" },
  ];
  assert.equal(resumirExecucao(fechavel).fechamentoDocumental, true);
  assert.equal(resumirExecucao([{ ...fechavel[0], encaminhado: false }, fechavel[1]]).fechamentoDocumental, false);
  assert.equal(resumirExecucao([...fechavel, { id: "c", obrigatorio: true, aplicavel: true, critico: false, veredito: "MISSING" }]).fechamentoDocumental, false);
});

test("cumprimento no prazo: só vencidas entram, canceladas saem, mostra o denominador", () => {
  const agora = new Date("2026-11-28T12:00:00Z");
  const h = (n: number) => new Date(agora.getTime() + n * 3_600_000);
  const r = cumprimentoNoPrazo(
    [
      { prazoEm: h(-5), enviadoEm: h(-6), cancelada: false },
      { prazoEm: h(-4), enviadoEm: h(-3), cancelada: false },
      { prazoEm: h(-3), enviadoEm: null, cancelada: false },
      { prazoEm: h(-2), enviadoEm: null, cancelada: true },
      { prazoEm: h(2), enviadoEm: null, cancelada: false },
    ],
    agora,
  );
  assert.deepEqual(r, { noPrazo: 1, vencidas: 3 });
});

// ---- fotos (PHOTO_AI) ----
test("fotos: faltou mínimo, pendente ou nulo = inconclusivo; decididas, uma reprovação reprova", () => {
  assert.equal(vereditoDeFotos([], 1), "INCONCLUSIVE");
  assert.equal(vereditoDeFotos([{ parecer: null }], 1), "INCONCLUSIVE");
  assert.equal(vereditoDeFotos([{ parecer: "INCONCLUSIVE" }], 1), "INCONCLUSIVE");
  assert.equal(vereditoDeFotos([{ parecer: "PASSED" }, { parecer: null }], 1), "INCONCLUSIVE");
  assert.equal(vereditoDeFotos([{ parecer: "PASSED" }], 2), "INCONCLUSIVE");
  assert.equal(vereditoDeFotos([{ parecer: "PASSED" }, { parecer: "FAILED" }], 1), "FAILED");
  assert.equal(vereditoDeFotos([{ parecer: "PASSED" }], 1), "PASSED");
  assert.throws(() => vereditoDeFotos([], -1), /inválida/);
});

// ---- avaliação por tipo (PRD 09) ----
test("sim/não: a regra define a resposta esperada e 'não' conta como respondido", () => {
  const r = { tipo: "SIM_NAO", exigencia: "OBRIGATORIO" } as const;
  assert.equal(avaliarItem(r, { estado: "RESPONDIDA", booleano: true }).veredito, "PASSED");
  assert.equal(avaliarItem(r, { estado: "RESPONDIDA", booleano: false }).veredito, "FAILED");
  assert.equal(avaliarItem({ ...r, esperada: false }, { estado: "RESPONDIDA", booleano: false }).veredito, "PASSED");
  assert.equal(avaliarItem(r, null).veredito, "MISSING");
});

test("número: vírgula, limites inclusivos, unidade e sem Float", () => {
  const r = { tipo: "NUMERO", exigencia: "CRITICO", unidade: "°C", casas: 1, maximo: "5" } as const;
  const v = validarEntrada(r, { numero: "9,5" });
  assert.deepEqual(v, { ok: true, resposta: { estado: "RESPONDIDA", numero: "9.5" } });
  assert.equal(avaliarItem(r, resp(v)).motivo, "ACIMA_DO_LIMITE");
  assert.equal(avaliarItem(r, { estado: "RESPONDIDA", numero: "5" }).veredito, "PASSED", "limite inclusivo");
  assert.equal(avaliarItem(r, { estado: "RESPONDIDA", numero: "5.000001" }).veredito, "FAILED");
  assert.equal(avaliarItem({ ...r, minimo: "-20", maximo: "-18" }, { estado: "RESPONDIDA", numero: "-18.5" }).veredito, "PASSED");
  assert.equal(avaliarItem({ ...r, minimo: "-20", maximo: "-18" }, { estado: "RESPONDIDA", numero: "-21" }).motivo, "ABAIXO_DO_LIMITE");
  assert.equal(compararDecimais("0.1", "0.10"), 0);
  assert.equal(normalizarDecimal("-0,0"), "0");
  assert.equal(normalizarDecimal("1,2,3"), null);
  assert.equal(normalizarDecimal("abc"), null);
  assert.equal((validarEntrada(r, { numero: "9,55" }) as { erro: string }).erro, "Use no máximo 1 casa depois da vírgula.");
  assert.equal((validarEntrada(r, { numero: "9 graus" }) as { ok: boolean }).ok, false);
});

test("contagem: zero é resposta válida, campo vazio é ausência, decimal é recusado (A08)", () => {
  const r = { tipo: "CONTAGEM", exigencia: "OBRIGATORIO", minimo: "1" } as const;
  const zero = validarEntrada(r, { inteiro: "0" });
  assert.deepEqual(zero, { ok: true, resposta: { estado: "RESPONDIDA", inteiro: 0 } });
  assert.equal(avaliarItem({ ...r, minimo: null }, resp(zero)).veredito, "INCONCLUSIVE", "sem intervalo e obrigatório: revisão humana");
  assert.equal(avaliarItem(r, resp(zero)).veredito, "FAILED", "zero fora do intervalo esperado");
  const branco = validarEntrada(r, { inteiro: "" });
  assert.deepEqual(branco, { ok: true, resposta: { estado: "EM_BRANCO" } });
  assert.equal(avaliarItem(r, resp(branco)).veredito, "MISSING");
  assert.equal((validarEntrada(r, { inteiro: "1,5" }) as { ok: boolean }).ok, false);
  assert.equal(avaliarItem({ tipo: "CONTAGEM", exigencia: "OPCIONAL" }, { estado: "RESPONDIDA", inteiro: 6 }).motivo, "INFORMATIVO");
});

test("escolha e texto: opção aceitável, texto obrigatório e revisão humana quando a qualidade depende de julgamento", () => {
  const e = { tipo: "ESCOLHA", exigencia: "OBRIGATORIO", opcoes: ["Íntegra", "Danificada", "Ausente"], opcoesAceitas: ["Íntegra"] } as const;
  assert.equal(avaliarItem(e, { estado: "RESPONDIDA", escolha: "Íntegra" }).veredito, "PASSED");
  assert.equal(avaliarItem(e, { estado: "RESPONDIDA", escolha: "Ausente" }).veredito, "FAILED");
  assert.equal((validarEntrada(e, { escolha: "Outra" }) as { ok: boolean }).ok, false);
  const t = { tipo: "TEXTO", exigencia: "OBRIGATORIO" } as const;
  assert.equal(avaliarItem(t, { estado: "EM_BRANCO" }).veredito, "MISSING");
  assert.equal(avaliarItem(t, { estado: "RESPONDIDA", texto: "ok" }).veredito, "PASSED");
  assert.equal(avaliarItem({ ...t, revisaoHumana: true }, { estado: "RESPONDIDA", texto: "ok" }).veredito, "INCONCLUSIVE");
});

test("item com foto: foto faltando bloqueia o envio; a falha objetiva manda; sem decisão fica inconclusivo", () => {
  const r = { tipo: "NUMERO", exigencia: "CRITICO", casas: 1, maximo: "5", fotoMin: 1, fotoMax: 2 } as const;
  const dentro = { estado: "RESPONDIDA", numero: "4" } as const;
  assert.equal(pendenciaDeEnvio(r, dentro, 0), "Falta a foto.");
  assert.equal(pendenciaDeEnvio(r, dentro, 1), null);
  assert.equal(pendenciaDeEnvio({ ...r, fotoMin: 2 }, dentro, 1), "Faltam fotos: 1 de 2.");
  assert.equal(pendenciaDeEnvio(r, null, 1), "Falta responder.");
  assert.equal(pendenciaDeEnvio({ ...r, exigencia: "OPCIONAL" }, null, 0), null);
  assert.equal(avaliarItem(r, dentro, []).motivo, "FOTO_FALTANDO");
  assert.equal(avaliarItem(r, dentro, [{ parecer: null }]).veredito, "INCONCLUSIVE");
  assert.equal(avaliarItem(r, dentro, [{ parecer: "PASSED" }]).veredito, "PASSED");
  assert.equal(avaliarItem(r, dentro, [{ parecer: "FAILED" }]).veredito, "FAILED");
  assert.equal(avaliarItem(r, { estado: "RESPONDIDA", numero: "9.5" }, [{ parecer: "PASSED" }]).veredito, "FAILED");
  assert.equal(avaliarItem({ tipo: "FOTO", exigencia: "OBRIGATORIO", fotoMin: 1 }, null, []).veredito, "MISSING");
  assert.equal(avaliarItem({ tipo: "FOTO", exigencia: "OBRIGATORIO", fotoMin: 1 }, null, [{ parecer: "INCONCLUSIVE" }]).veredito, "INCONCLUSIVE");
});

// ---- transições da execução ----
test("execução: caminho feliz, atraso, envio com atraso e transições inválidas", () => {
  assert.equal(transicionar("PREVISTA", "abrir"), "ABERTA");
  assert.equal(transicionar("ABERTA", "assumir"), "EM_EXECUCAO");
  assert.equal(transicionar("EM_EXECUCAO", "enviar"), "ENVIADA");
  assert.equal(transicionar("ENVIADA", "encaminhar_revisao"), "EM_REVISAO");
  assert.equal(transicionar("EM_REVISAO", "encerrar"), "ENCERRADA");
  assert.equal(transicionar("ENCERRADA", "reabrir_revisao"), "EM_REVISAO");
  assert.throws(() => transicionar("ABERTA", "enviar"), TransicaoInvalida);
  assert.throws(() => transicionar("ENCERRADA", "cancelar"), TransicaoInvalida);
  const prazo = new Date("2026-11-28T10:30:00Z");
  const antes = new Date("2026-11-28T10:00:00Z");
  const depois = new Date("2026-11-28T11:00:00Z");
  assert.equal(estaAtrasada("EM_EXECUCAO", prazo, depois), true);
  assert.equal(estaAtrasada("ENVIADA", prazo, depois), false);
  assert.equal(situacaoVisivel({ estado: "ABERTA", prazoEm: prazo, enviadoEm: null }, depois), "ATRASADA");
  assert.equal(situacaoVisivel({ estado: "EM_REVISAO", prazoEm: prazo, enviadoEm: antes }, depois), "ENVIADA", "revisão pendente não atrasa quem entregou a tempo");
  assert.equal(situacaoVisivel({ estado: "EM_REVISAO", prazoEm: prazo, enviadoEm: depois }, depois), "ENVIADA_COM_ATRASO");
  assert.equal(enviadaComAtraso(depois, prazo), true);
});

test("prazo padrão de correção: três horas depois, na hora cheia (07:24 vira 10:00)", () => {
  assert.equal(horaLocal(prazoPadraoDeCorrecao(new Date("2026-11-28T10:24:00Z")), "America/Sao_Paulo"), "10:00");
});

// ---- ação corretiva ----
test("ação: independência de pessoa (corretor e responsável atual) e 'Falta outro revisor'", () => {
  const a = { responsavelId: "carlos", corretorId: "carlos" };
  assert.deepEqual(podeConferir(a, { identityId: "carlos", revisor: true }).ok, false);
  assert.equal(podeConferir(a, { identityId: "ana", revisor: false }).ok, false);
  assert.equal(podeConferir(a, { identityId: "ana", revisor: true }).ok, true);
  const reatribuida = { responsavelId: "ana", corretorId: "carlos" };
  assert.equal(podeConferir(reatribuida, { identityId: "ana", revisor: true }).ok, false, "o novo responsável também não confere");
  assert.equal(podeConferir(reatribuida, { identityId: "carlos", revisor: true }).ok, false);
  assert.equal(faltaOutroRevisor(["carlos"], a), true);
  assert.equal(faltaOutroRevisor(["carlos", "ana"], a), false);
  assert.equal(faltaOutroRevisor([], a), true);
});

test("ação: fluxo abrir -> enviar -> devolver -> enviar -> verificar, e prova velha não vale", () => {
  assert.equal(transicionarAcao("ABERTA", "iniciar"), "EM_ANDAMENTO");
  assert.equal(transicionarAcao("ABERTA", "enviar_correcao"), "AGUARDANDO_CONFERENCIA");
  assert.equal(transicionarAcao("AGUARDANDO_CONFERENCIA", "devolver"), "EM_ANDAMENTO");
  assert.equal(transicionarAcao("AGUARDANDO_CONFERENCIA", "verificar"), "VERIFICADA");
  assert.throws(() => transicionarAcao("VERIFICADA", "verificar"), AcaoInvalida);
  assert.throws(() => transicionarAcao("EM_ANDAMENTO", "verificar"), AcaoInvalida);
  const ok = { intervencao: "Ajustei a borracha.", hashNovo: "h2", hashesAnteriores: ["h1"], enviadaDepoisDeAbrir: true };
  assert.equal(validarEnvioDeCorrecao(ok).ok, true);
  assert.equal(validarEnvioDeCorrecao({ ...ok, hashNovo: "h1" }).ok, false, "mesma foto com outro id não é prova nova");
  assert.equal(validarEnvioDeCorrecao({ ...ok, enviadaDepoisDeAbrir: false }).ok, false);
  assert.equal(validarEnvioDeCorrecao({ ...ok, intervencao: "ok" }).ok, false);
});

// ---- agenda e fuso ----
const manha: RegraAgenda = { recorrencia: "DIARIA", diasSemana: [], inicioHora: "07:00", prazoHora: "07:30", fuso: "America/Sao_Paulo", inicioVigencia: "2026-11-01" };

test("agenda: diária, dias da semana, pontual e exceção por data", () => {
  const de = new Date("2026-11-28T00:00:00Z");
  const ate = new Date("2026-12-02T00:00:00Z");
  assert.deepEqual(gerarOcorrencias(manha, de, ate).map((o) => o.diaOperacional), ["2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01"]);
  assert.equal(gerarOcorrencias({ ...manha, excecoes: ["2026-11-29"] }, de, ate).length, 3);
  const seg_qua: RegraAgenda = { ...manha, recorrencia: "SEMANAL", diasSemana: [1, 3] };
  assert.deepEqual(gerarOcorrencias(seg_qua, de, ate).map((o) => o.diaOperacional), ["2026-11-30"], "só segunda e quarta; a quarta (2/12 07:00 local) cai depois da janela");
  assert.deepEqual(gerarOcorrencias({ ...manha, recorrencia: "PONTUAL", dataPontual: "2026-11-30" }, de, ate).map((o) => o.diaOperacional), ["2026-11-30"]);
  assert.equal(gerarOcorrencias(manha, de, ate).length, gerarOcorrencias(manha, de, ate).length, "determinístico");
  const o = gerarOcorrencias(manha, de, ate)[0];
  assert.equal(o.inicio.toISOString(), "2026-11-28T10:00:00.000Z", "07:00 de São Paulo é 10:00 UTC");
  assert.equal(o.prazo.toISOString(), "2026-11-28T10:30:00.000Z");
});

test("agenda: virada da noite 22h -> 01h, dia operacional é o do início", () => {
  const noite: RegraAgenda = { ...manha, inicioHora: "22:00", prazoHora: "01:00" };
  const [o] = gerarOcorrencias(noite, new Date("2026-11-28T12:00:00Z"), new Date("2026-11-29T12:00:00Z"));
  assert.equal(o.diaOperacional, "2026-11-28");
  assert.equal(o.inicio.toISOString(), "2026-11-29T01:00:00.000Z");
  assert.equal(o.prazo.toISOString(), "2026-11-29T04:00:00.000Z");
  assert.equal(horaLocal(o.prazo, "America/Sao_Paulo"), "01:00");
});

test("fuso: Rio Branco e horário de verão (horário inexistente e repetido)", () => {
  assert.equal(civilParaInstante({ ano: 2026, mes: 11, dia: 28, hora: 7, minuto: 0 }, "America/Rio_Branco").instante.toISOString(), "2026-11-28T12:00:00.000Z");
  // Nova York, 2026: salto em 8/mar (02:30 não existe) e repetição em 1/nov (01:30 acontece duas vezes).
  const inexistente = civilParaInstante({ ano: 2026, mes: 3, dia: 8, hora: 2, minuto: 30 }, "America/New_York");
  assert.equal(inexistente.situacao, "inexistente");
  assert.equal(inexistente.instante.toISOString(), "2026-03-08T07:30:00.000Z", "vale logo depois do salto (03:30 EDT)");
  const repetido = civilParaInstante({ ano: 2026, mes: 11, dia: 1, hora: 1, minuto: 30 }, "America/New_York");
  assert.equal(repetido.situacao, "repetido");
  assert.equal(repetido.instante.toISOString(), "2026-11-01T05:30:00.000Z", "usa a primeira vez");
  const regra: RegraAgenda = { ...manha, fuso: "America/New_York", inicioHora: "02:30", prazoHora: "05:00", inicioVigencia: "2026-03-01" };
  const [o] = gerarOcorrencias(regra, new Date("2026-03-08T00:00:00Z"), new Date("2026-03-09T00:00:00Z"));
  assert.ok(o.avisos.length > 0, "a prévia explica o horário inexistente");
});

test("prévia: próximas ocorrências em ordem e dentro da vigência", () => {
  const regra: RegraAgenda = { ...manha, recorrencia: "SEMANAL", diasSemana: [6], fimVigencia: "2026-12-12" };
  const p = proximasOcorrencias(regra, new Date("2026-11-28T09:00:00Z"), 10);
  assert.deepEqual(p.map((o) => o.diaOperacional), ["2026-11-28", "2026-12-05", "2026-12-12"]);
  assert.equal(restante(new Date("2026-11-28T10:30:00Z"), new Date("2026-11-28T10:05:00Z")).texto, "Faltam 25 min");
  assert.equal(restante(new Date("2026-11-28T10:30:00Z"), new Date("2026-11-28T10:40:00Z")).vencido, true);
});

// ---- foto: tipo real e metadados ----
function jpegComExif(orientacao: number) {
  const exif = Buffer.from([0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 2, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientacao, 0, 0, 0x88, 0x25, 0, 4, 0, 0, 0, 1, 0, 0, 0, 0x1a, 0, 0, 0, 0]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 0xff]), exif]);
  const sos = Buffer.from([0xff, 0xda, 0, 4, 1, 2, 0x12, 0x34, 0xff, 0xd9]);
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0x4a, 0x46]), app1, sos]);
}

test("foto: tipo vem dos bytes, EXIF/GPS sai e só a orientação fica", () => {
  const limpo = limparImagem(jpegComExif(6));
  assert.equal(limpo.mime, "image/jpeg");
  assert.equal(limpo.removeuMetadados, true);
  assert.ok(!limpo.dados.includes(Buffer.from([0x88, 0x25])), "ponteiro de GPS removido");
  assert.ok(limpo.dados.includes(Buffer.from("Exif")), "ficou só o EXIF mínimo de orientação");
  assert.equal(limpo.dados.indexOf(Buffer.from([0, 6, 0, 0, 0, 0])) > 0, true);
  assert.equal(limparImagem(jpegComExif(1)).dados.includes(Buffer.from("Exif")), false, "sem orientação a corrigir, nenhum EXIF");

  const crc = Buffer.alloc(4);
  const chunk = (t: string, d: Buffer) => Buffer.concat([Buffer.from([0, 0, 0, d.length]), Buffer.from(t, "latin1"), d, crc]);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", Buffer.alloc(13)), chunk("tEXt", Buffer.from("GPS=-23.5,-46.6")), chunk("IDAT", Buffer.from([1])), chunk("IEND", Buffer.alloc(0))]);
  const p = limparImagem(png);
  assert.equal(p.mime, "image/png");
  assert.equal(p.removeuMetadados, true);
  assert.ok(!p.dados.includes(Buffer.from("GPS=")));

  assert.throws(() => limparImagem(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')), ImagemInvalida);
  assert.throws(() => limparImagem(Buffer.from("<html></html>")), ImagemInvalida);
  assert.throws(() => limparImagem(Buffer.alloc(0)), ImagemInvalida);
  assert.throws(() => limparImagem(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(9 * 1024 * 1024)])), /grande demais/);
});
