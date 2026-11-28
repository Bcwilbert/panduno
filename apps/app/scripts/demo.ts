// Demonstração da Entrega 1 (lado do produto). Roda DENTRO do container do app, depois que o worker abriu as
// duas lojas: os titulares aceitam o convite da outbox, criam Cozinha e Salão e convidam um colaborador da Cozinha.
// A senha das contas de demonstração vem de DEMO_SENHA (gerada em infra/dev/.env) e só vale no ambiente local.
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { prisma } from "../src/lib/db";
import { aceitarConvite } from "../src/lib/convites";
import { resolverContexto } from "../src/lib/contexto";
import { criarSetor } from "../src/lib/loja/setores";
import { convidar } from "../src/lib/loja/pessoas";
import { criarEquipamento } from "../src/lib/loja/equipamentos";

const senha = process.env.DEMO_SENHA;
if (!senha || senha.length < 10) throw new Error("Defina DEMO_SENHA (10+ caracteres). O infra/dev/demo.sh faz isso.");

const TITULARES = [
  { rotulo: "A", email: "ana@demo-panduno.test", colab: { nome: "Carlos Cozinha", email: "carlos@demo-panduno.test" } },
  { rotulo: "B", email: "beto@demo-panduno.test", colab: { nome: "Bia Cozinha", email: "bia@demo-panduno.test" } },
];

async function main() {
  const lojas: unknown[] = [];
  for (const t of TITULARES) {
    const conv = await prisma.tenantInvite.findFirst({ where: { email: t.email, papel: "TITULAR" }, orderBy: { createdAt: "desc" } });
    if (!conv) throw new Error(`Convite do titular ${t.rotulo} não encontrado: o worker já abriu a loja?`);
    let identityId: string;
    if (!conv.usadoEm) {
      const msg = await prisma.emailOutbox.findFirstOrThrow({ where: { tenantId: conv.tenantId, para: t.email, status: "PENDENTE" }, orderBy: { createdAt: "desc" } });
      const link = (JSON.parse(msg.corpo) as { link: string }).link;
      identityId = (await aceitarConvite(link.split("/convite/")[1], { senha })).identityId;
      console.log(`Titular ${t.rotulo} aceitou o convite (${t.email}).`);
    } else {
      identityId = (await prisma.appIdentity.findUniqueOrThrow({ where: { email: t.email } })).id;
    }
    const pessoa = await prisma.appIdentity.findUniqueOrThrow({ where: { id: identityId } });
    const r = await resolverContexto({ identityId, nome: pessoa.name, email: pessoa.email }, conv.tenantId, { estrito: true });
    if (r.tipo !== "ok") throw new Error(`Loja ${t.rotulo} não está pronta: ${r.tipo}`);
    const ctx = r.ctx;

    const cozinha = (await ctx.db.sector.findUnique({ where: { nome: "Cozinha" } })) ?? (await criarSetor(ctx, "Cozinha"));
    if (!(await ctx.db.sector.findUnique({ where: { nome: "Salão" } }))) await criarSetor(ctx, "Salão");
    if ((await ctx.db.equipment.count()) === 0) {
      await criarEquipamento(ctx, { nome: "Geladeira 1", categoria: "Geladeira", sectorId: cozinha.id });
      await criarEquipamento(ctx, { nome: "Freezer 1", categoria: "Freezer", sectorId: cozinha.id });
    }
    if (!(await prisma.appIdentity.findUnique({ where: { email: t.colab.email } }))) {
      const c = await convidar(ctx, { nome: t.colab.nome, email: t.colab.email, papel: "COLABORADOR", revisor: false, setorIds: [cozinha.id] });
      await aceitarConvite(c.token!, { senha });
      console.log(`Colaborador ${t.colab.nome} convidado só para a Cozinha e já entrou.`);
    }
    lojas.push({ rotulo: t.rotulo, tenantId: conv.tenantId, nomeLoja: ctx.nomeLoja, titular: t.email, colaborador: t.colab.email });
  }
  writeFileSync("/tmp/demo-estado.json", JSON.stringify({ lojas }, null, 2));
  console.log(JSON.stringify({ lojas }, null, 2));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
