import { test, after } from "node:test";
import assert from "node:assert/strict";
import { encerrarCentro } from "../src/worker/centro";
import { prisma } from "../src/lib/db";
import { encerrarTodosOsPools } from "../src/lib/tenant/pool";
import { modulosContratados } from "../src/lib/loja/assinatura";
import { cartoesDeModulos, moduloDireto, type Ator } from "../src/lib/permissoes";
import { criarLojaNoCenter, opt, provisionar } from "./helpers";

after(async () => {
  await encerrarTodosOsPools();
  await encerrarCentro();
  await prisma.$disconnect();
});

const titular: Ator = { identityId: "t", papel: "TITULAR", revisor: false, setorIds: [] };
const colab: Ator = { identityId: "c", papel: "COLABORADOR", revisor: false, setorIds: ["s"] };

test("módulos da loja: a projeção do Center decide o que está contratado e a tela inicial reflete isso", opt, async () => {
  const loja = await criarLojaNoCenter("Modulos", "TRIALING", { modelo: true });
  const r = await provisionar(loja);
  assert.equal(r.ok, true, r.erro);

  const contratados = await modulosContratados(loja.tenantId);
  assert.ok(contratados.includes("CHECKLISTS"), "a loja modelo tem todos os módulos ativos");
  assert.equal(cartoesDeModulos(titular, contratados).find((c) => c.modulo.chave === "CHECKLISTS")?.estado, "CONTRATADO");
  assert.equal(moduloDireto(colab, contratados)?.inicio, "/checklists", "colaborador com um módulo só entra direto");
  assert.equal(moduloDireto(titular, contratados), null, "titular vê a tela inicial");

  // Módulo que não está ativo na projeção: titular vê a vitrine, colaborador não vê nada e cai na tela inicial.
  const p = await prisma.tenantProjection.findUniqueOrThrow({ where: { tenantId: loja.tenantId } });
  const modulos = (p.modulos as { chave: string; estado: string }[]).map((m) => (m.chave === "CHECKLISTS" ? { ...m, estado: "ENCERRADO" } : m));
  await prisma.tenantProjection.update({ where: { tenantId: loja.tenantId }, data: { modulos } });
  const sem = await modulosContratados(loja.tenantId);
  assert.ok(!sem.includes("CHECKLISTS"));
  assert.equal(cartoesDeModulos(titular, sem).find((c) => c.modulo.chave === "CHECKLISTS")?.estado, "NAO_CONTRATADO");
  assert.equal(cartoesDeModulos(colab, sem).length, 0);
  assert.equal(moduloDireto(colab, sem), null);
});
