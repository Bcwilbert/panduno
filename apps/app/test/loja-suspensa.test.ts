import { test, after } from "node:test";
import assert from "node:assert/strict";
import { encerrarCentro } from "../src/worker/centro";
import { prisma } from "../src/lib/db";
import { AcessoNegado, resolverContexto } from "../src/lib/contexto";
import { aceitarConvite } from "../src/lib/convites";
import { criarSetor } from "../src/lib/loja/setores";
import { convidar } from "../src/lib/loja/pessoas";
import { lerAssinatura } from "../src/lib/loja/assinatura";
import { podeVerAssinaturaComLojaPausada, type Ator } from "../src/lib/permissoes";
import { encerrarTodosOsPools } from "../src/lib/tenant/pool";
import { contextoDe, opt, provisionarEAceitar } from "./helpers";

after(async () => {
  await encerrarTodosOsPools();
  await encerrarCentro();
  await prisma.$disconnect();
});

async function entrar(identityId: string, tenantId: string) {
  const p = await prisma.appIdentity.findUniqueOrThrow({ where: { id: identityId } });
  return resolverContexto({ identityId, nome: p.name, email: p.email }, tenantId, { estrito: true });
}

test("loja suspensa: só o titular alcança a assinatura (leitura); gerente e colaborador não, e nada mais da loja abre", opt, async () => {
  const { loja, identityId: titularId } = await provisionarEAceitar("Pausa");
  const ctx = await contextoDe(titularId, loja.tenantId);
  const cozinha = await criarSetor(ctx, "Cozinha");
  const conv = async (nome: string, papel: "GERENTE" | "COLABORADOR") => {
    const c = await convidar(ctx, { nome, email: `${papel.toLowerCase()}-${loja.tenantId.slice(3, 9)}@exemplo.test`, papel, revisor: false, setorIds: [cozinha.id] });
    return (await aceitarConvite(c.token!, { senha: "senha-segura-123" })).identityId;
  };
  const gerenteId = await conv("Gina Gerente", "GERENTE");
  const colabId = await conv("Caio Colab", "COLABORADOR");

  await prisma.tenantProjection.update({ where: { tenantId: loja.tenantId }, data: { statusLoja: "SUSPENDED" } });

  for (const [id, papel, pode] of [[titularId, "TITULAR", true], [gerenteId, "GERENTE", false], [colabId, "COLABORADOR", false]] as const) {
    const r = await entrar(id, loja.tenantId);
    // Nenhum contexto de loja abre: exigirLoja (páginas) e exigirAcao (ações) nunca recebem ctx e mandam para /preparando.
    assert.equal(r.tipo, "suspensa", `${papel}: loja suspensa não abre contexto`);
    if (r.tipo !== "suspensa") continue;
    assert.equal(r.papel, papel);
    assert.equal(podeVerAssinaturaComLojaPausada(r.papel), pode, `${papel}: assinatura com a loja pausada`);

    const ator: Ator = { identityId: id, papel: r.papel, revisor: false, setorIds: [] };
    if (pode) {
      const a = await lerAssinatura({ tenantId: r.tenantId, ator });
      assert.equal(a?.nomeLoja, loja.nomeLoja, "o titular lê a projeção mesmo com a loja suspensa");
    } else {
      await assert.rejects(() => lerAssinatura({ tenantId: r.tenantId, ator }), AcessoNegado);
    }
  }

  // Gerente com a consulta delegada na loja pronta continua podendo; suspensa, a delegação não vale (mora no banco da loja).
  assert.equal(podeVerAssinaturaComLojaPausada("GERENTE"), false);
  await prisma.tenantProjection.update({ where: { tenantId: loja.tenantId }, data: { statusLoja: "READY" } });
  assert.equal((await entrar(titularId, loja.tenantId)).tipo, "ok", "reativada, a loja volta a abrir");
});
