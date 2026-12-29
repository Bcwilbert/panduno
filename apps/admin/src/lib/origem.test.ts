// Os testes da rota exigem DATABASE_URL (como lojas.test.ts).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/leads/route";
import { prisma } from "@/lib/db";
import { codigoOrigem } from "@/lib/origem";

const opt = { skip: process.env.DATABASE_URL ? false : "sem DATABASE_URL" };
const whatsapp = `11${String(Date.now()).slice(-9)}`;
const base = { nome: "Teste Origem", restaurante: "Casa Teste", whatsapp, interesse: "Checklist grátis" };

const enviar = (corpo: object, ip = whatsapp) =>
  POST(new NextRequest("http://localhost/api/leads", { method: "POST", body: JSON.stringify(corpo), headers: { "x-forwarded-for": ip } }));

after(async () => {
  if (!opt.skip) await prisma.lead.deleteMany({ where: { whatsapp } });
  await prisma.$disconnect();
});

test("código de anúncio: só minúscula, número, hífen e sublinhado, até 80", () => {
  for (const bom of ["meta", "f1-checklist", "a1_abertura", "x".repeat(80)]) assert.equal(codigoOrigem.parse(bom), bom);
  for (const ruim of ["", "Meta", "a b", "ação", "<script>", "=1+1", "a\n", "x".repeat(81), 7, null, undefined, ["meta"], {}])
    assert.equal(codigoOrigem.parse(ruim), null);
  // cadastro sem o código continua valendo
  assert.deepEqual(z.object({ c: codigoOrigem }).parse({}), { c: null });
});

test("cadastro guarda a origem, descarta código ruim e não perde a primeira ao repetir", opt, async () => {
  const envios = [
    { ...base, utm_source: "meta", utm_medium: "pago", utm_campaign: "f1-checklist", utm_content: "a1-abertura" },
    { ...base, utm_source: "META!", utm_content: { a: 1 }, utm_campaign: "f2" },
    base,
  ];
  for (const e of envios) assert.equal((await enviar(e)).status, 200);
  const leads = await prisma.lead.findMany({ where: { whatsapp }, orderBy: { createdAt: "asc" } });
  assert.deepEqual(
    leads.map((l) => [l.utmSource, l.utmMedium, l.utmCampaign, l.utmContent]),
    [["meta", "pago", "f1-checklist", "a1-abertura"], [null, null, "f2", null], [null, null, null, null]],
  );
});

test("cadastro sem o nome do restaurante entra; nome de uma letra continua recusado", opt, async () => {
  const semNome = { nome: base.nome, whatsapp, interesse: "Calculadora do Prato" };
  assert.equal((await enviar(semNome, "sem-restaurante")).status, 200);
  assert.equal((await enviar({ ...semNome, restaurante: "" }, "sem-restaurante")).status, 200);
  assert.equal((await enviar({ ...semNome, restaurante: "X" }, "sem-restaurante")).status, 400);
  const leads = await prisma.lead.findMany({ where: { whatsapp, interesse: "Calculadora do Prato" } });
  assert.deepEqual(leads.map((l) => l.restaurante), ["", ""]);
});
