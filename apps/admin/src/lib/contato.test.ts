// As regras rodam sempre; os testes com banco exigem DATABASE_URL (como lojas.test.ts).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { anotarParada, ehCelular, enderecoWhatsapp, mensagemChecklist, NOTA_PAROU, primeiroNome, situacaoDoNumero } from "@/lib/contato";
import { chamadosHoje, marcarChamado, pararContato, situacoes } from "@/lib/contato-dados";
import { inicioDoDia } from "@/lib/datas";
import { prisma } from "@/lib/db";

const RESTO =
  "Aqui é da Panduno. Você pegou o nosso checklist de abertura e fechamento da cozinha. Conseguiu abrir o PDF?\n\n" +
  "Uma dica: comece só pela folha de fechamento, por uma semana. Ela já inclui o que deixar pronto para o dia seguinte.\n\n" +
  "E me conta: o que mais aperta aí hoje, o preço dos pratos, as folgas da equipe ou as promoções? Se preferir não receber mensagens, é só avisar.";

test("primeiro nome: acento, maiúsculas, &, emoji e texto que não é nome", () => {
  const casos: [string, string | null][] = [
    ["JOSÉ DA SILVA", "José"], ["érica souza", "Érica"], ["Joa\u0303o Teste", "João"], ["  ana   lima", "Ana"],
    ["Ana&Bia", "Ana"], ["Bia & Caio", "Bia"], ["🍕 Duda", "Duda"], ["Eva🍕", "Eva"], ["Ana-Clara Teste", "Ana-clara"],
    ["", null], ["   ", null], ["🍕🍕", null], ["&&", null], ["J Teste", null], ["https://golpe.test clique", null],
    ["golpe.test", null], ["12345", null], ["<b>Ana</b>", null], ["<img src=x>", null], ["@golpe", null], ["(Ana)", "Ana"], ["a".repeat(31), null], ["\ud83c", null],
  ];
  for (const [nome, esperado] of casos) assert.equal(primeiroNome(nome), esperado, JSON.stringify(nome));
});

test("endereço: computador e celular levam a mensagem inteira, com acentos e quebras de linha", () => {
  for (const [nome, comeco] of [["ÉRICA TESTE", "Oi, Érica! "], ["Ana & Bia", "Oi, Ana! "], ["🍕 Caio", "Oi, Caio! "], ["", "Oi! "]]) {
    const texto = mensagemChecklist(nome);
    const web = enderecoWhatsapp({ whatsapp: "11900000001", celular: false, texto });
    const cel = enderecoWhatsapp({ whatsapp: "11900000001", celular: true, texto });
    assert.ok(web.startsWith("https://web.whatsapp.com/send?phone=5511900000001&text=Oi"));
    assert.ok(cel.startsWith("https://wa.me/5511900000001?text=Oi"));
    assert.equal(web.split("%0A%0A").length, 3);
    assert.deepEqual([...new URL(web).searchParams.keys()], ["phone", "text"]);
    for (const u of [web, cel]) assert.equal(new URL(u).searchParams.get("text"), comeco + RESTO);
  }
});

test("endereço: o texto não cria outro parâmetro, e sem texto a conversa abre vazia", () => {
  const u = new URL(enderecoWhatsapp({ whatsapp: "11900000001", celular: false, texto: "a&phone=1#b?c 🍕" }));
  assert.equal(u.searchParams.get("text"), "a&phone=1#b?c 🍕");
  assert.deepEqual(u.searchParams.getAll("phone"), ["5511900000001"]);
  assert.equal(enderecoWhatsapp({ whatsapp: "11900000001", celular: false }), "https://web.whatsapp.com/send?phone=5511900000001");
  assert.equal(enderecoWhatsapp({ whatsapp: "11900000001", celular: true }), "https://wa.me/5511900000001");
});

test("celular ou computador", () => {
  assert.ok(ehCelular("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148"));
  assert.ok(ehCelular("Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile"));
  assert.ok(!ehCelular("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/140"));
  assert.ok(!ehCelular(null));
});

test("situação do número olha todos os cadastros", () => {
  const novo = { status: "NOVO" as const, notas: null };
  assert.equal(situacaoDoNumero([novo, novo]), "por-chamar");
  assert.equal(situacaoDoNumero([novo, { status: "EM_CONTATO", notas: null }]), "chamado");
  assert.equal(situacaoDoNumero([novo, { status: "PERDIDO", notas: "Sem interesse" }]), "chamado");
  assert.equal(situacaoDoNumero([novo, { status: "PERDIDO", notas: anotarParada("Ligar cedo") }]), "parou");
});

test("a nota de quem parou não apaga a anterior nem se repete", () => {
  assert.equal(anotarParada(null), NOTA_PAROU);
  assert.equal(anotarParada("Ligar cedo"), `${NOTA_PAROU}\nLigar cedo`);
  assert.equal(anotarParada(anotarParada("Ligar cedo")), `${NOTA_PAROU}\nLigar cedo`);
});

const opt = { skip: process.env.DATABASE_URL ? false : "sem DATABASE_URL" };
const [n1, n2] = ["1", "2"].map((p) => `1${p}${String(Date.now()).slice(-9)}`);
const criar = (whatsapp: string, dados: object = {}) =>
  prisma.lead.create({ data: { nome: "Teste Contato", restaurante: "Casa Teste", interesse: "Checklist grátis", whatsapp, ...dados } });
const ler = (whatsapp: string) => prisma.lead.findMany({ where: { whatsapp }, orderBy: { createdAt: "asc" } });

after(async () => {
  if (!opt.skip) await prisma.lead.deleteMany({ where: { whatsapp: { in: [n1, n2] } } });
  await prisma.$disconnect();
});

test("chamar marca os dois cadastros do número uma vez só, e conta uma pessoa", opt, async () => {
  const antes = await chamadosHoje();
  await criar(n1);
  await criar(n1, { interesse: "Calculadora do Prato" });
  await criar(n2);
  assert.equal(await marcarChamado(n1), "marcado");
  assert.deepEqual((await ler(n1)).map((l) => l.status), ["EM_CONTATO", "EM_CONTATO"]);
  assert.equal((await ler(n2))[0].status, "NOVO");
  assert.equal(await chamadosHoje(), antes + 1);
  await criar(n1);
  assert.equal(await marcarChamado(n1), "chamado");
  // O dia vira à meia-noite de Brasília.
  const meiaNoite = inicioDoDia();
  await prisma.lead.updateMany({ where: { whatsapp: n1 }, data: { statusAtualizadoEm: new Date(meiaNoite.getTime() - 1000) } });
  assert.equal(await chamadosHoje(), antes);
  await prisma.lead.updateMany({ where: { whatsapp: n1 }, data: { statusAtualizadoEm: meiaNoite } });
  assert.equal(await chamadosHoje(), antes + 1);
});

test("quem já está em outro estado não muda ao chamar", opt, async () => {
  await prisma.lead.updateMany({ where: { whatsapp: n2 }, data: { status: "DEMO_MARCADA" } });
  assert.equal(await marcarChamado(n2), "chamado");
  assert.equal((await ler(n2))[0].status, "DEMO_MARCADA");
});

test("pediu para parar: vale para todos os cadastros e continua valendo se a pessoa se cadastrar de novo", opt, async () => {
  await prisma.lead.update({ where: { id: (await ler(n1))[0].id }, data: { notas: "Ligar cedo" } });
  await pararContato(n1);
  const parados = await ler(n1);
  assert.ok(parados.every((l) => l.status === "PERDIDO" && l.notas?.startsWith(NOTA_PAROU)));
  assert.equal(parados[0].notas, `${NOTA_PAROU}\nLigar cedo`);
  await criar(n1);
  assert.equal((await situacoes([n1, n2])).get(n1), "parou");
  assert.equal((await situacoes([n1, n2])).get(n2), "chamado");
  assert.equal(await marcarChamado(n1), "parou");
  assert.equal((await ler(n1)).at(-1)!.status, "NOVO");
});
