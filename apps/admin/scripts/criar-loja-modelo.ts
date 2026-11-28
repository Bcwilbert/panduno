// Cria (ou reencontra) a Loja Modelo: cliente interno sem assinatura, com a loja, o trabalho de provisionamento
// e todos os módulos liberados como cortesia. Roda DENTRO do container da central, com a DATABASE_URL do Center.
// Uso: MODELO_TITULAR_EMAIL=... [MODELO_TITULAR_NOME=...] [MODELO_NOME=...] npm run loja-modelo
// Repetir não duplica nada. O worker abre a loja depois; quando estiver "Pronta", rode o script do app.
import "dotenv/config";
import { prisma } from "../src/lib/db";
import { garantirLojaEProvisionamento } from "../src/lib/lojas";

async function main() {
  const email = process.env.MODELO_TITULAR_EMAIL?.trim().toLowerCase();
  if (!email) throw new Error("Defina MODELO_TITULAR_EMAIL (e-mail do titular da loja modelo).");
  const nome = process.env.MODELO_NOME?.trim() || "Loja Modelo Panduno";
  const titular = process.env.MODELO_TITULAR_NOME?.trim() || "Titular da Loja Modelo";

  const r = await prisma.$transaction(async (tx) => {
    let cliente = await tx.client.findUnique({ where: { email } });
    if (cliente && !cliente.modelo) throw new Error(`O e-mail ${email} já pertence a um cliente real; use outro para a loja modelo.`);
    cliente ??= await tx.client.create({ data: { nome, contato: titular, whatsapp: "00000000000", email, modelo: true, acessoLiberado: true } });

    const tenant = await garantirLojaEProvisionamento(tx, cliente.id);

    const modulos = await tx.module.findMany({ where: { ativo: true }, select: { id: true, chave: true } });
    const inicio = new Date();
    for (const m of modulos) {
      await tx.moduleEntitlement.upsert({
        where: { tenantId_moduleId_origem: { tenantId: tenant.id, moduleId: m.id, origem: "MODELO" } },
        create: { tenantId: tenant.id, moduleId: m.id, origem: "MODELO", estado: "ATIVO", inicio, fim: null },
        update: { estado: "ATIVO", fim: null },
      });
    }
    return { cliente, tenant, modulos: modulos.map((m) => m.chave) };
  });

  console.log(`Cliente: ${r.cliente.nome} <${r.cliente.email}> (modelo)`);
  console.log(`Módulos liberados (cortesia): ${r.modulos.join(", ")}`);
  console.log(`Status da loja: ${r.tenant.status}`);
  console.log(`MODELO_TENANT_ID=${r.tenant.id}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
