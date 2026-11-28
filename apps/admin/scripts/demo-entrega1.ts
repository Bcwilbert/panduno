// Demonstração da Entrega 1 (lado do Center): cria o plano e duas lojas fictícias e dispara, pelo handler REAL
// do webhook, eventos sintéticos equivalentes da Stripe (nenhuma chamada à Stripe). Cada loja recebe dois eventos
// com ids diferentes e um deles é reenviado; o resultado esperado é UMA loja e UM trabalho por cliente.
// Uso: DATABASE_URL=<banco do Center local> npm run demo:entrega1
import "dotenv/config";
import { prisma } from "../src/lib/db";
import { processarEventoStripe } from "../src/lib/webhook-stripe";
import { eventoAssinatura, eventoCheckoutConcluido, stripeSintetico, type AssinaturaSintetica } from "../src/lib/stripe-sintetico";

const LOJAS = [
  { rotulo: "A", nome: "Cantina da Praça (demo A)", contato: "Ana Titular", email: "ana@demo-panduno.test" },
  { rotulo: "B", nome: "Hamburgueria do Beto (demo B)", contato: "Beto Titular", email: "beto@demo-panduno.test" },
];

async function main() {
  if (!/127\.0\.0\.1|localhost/.test(process.env.DATABASE_URL ?? "")) throw new Error("A demonstração só roda contra um banco local.");
  const plano = await prisma.plan.upsert({
    where: { slug: "demo-anual" },
    create: { nome: "Anual (demo)", slug: "demo-anual", precoCentavos: 5990, intervalo: "MONTH", trialDias: 7, fidelidadeMeses: 12, recursos: [], stripeProductId: "prod_demo_anual", stripePriceId: "price_demo_anual" },
    update: {},
  });
  const agora = Math.floor(Date.now() / 1000);
  for (const l of LOJAS) {
    const client = await prisma.client.upsert({
      where: { email: l.email },
      create: { nome: l.nome, contato: l.contato, whatsapp: "11999990000", email: l.email, stripeCustomerId: `cus_demo_${l.rotulo}` },
      update: {},
    });
    const sub: AssinaturaSintetica = {
      id: `sub_demo_${l.rotulo}`, customerId: `cus_demo_${l.rotulo}`, clientId: client.id, planId: plano.id,
      priceId: "price_demo_anual", productId: "prod_demo_anual", status: "trialing", trialEnd: agora + 7 * 86400, start: agora,
    };
    const stripe = stripeSintetico([sub]);
    const e1 = eventoCheckoutConcluido(sub, `evt_demo_${l.rotulo}_1`);
    const e2 = eventoAssinatura("customer.subscription.created", sub, `evt_demo_${l.rotulo}_2`);
    const r = [await processarEventoStripe(stripe, e1), await processarEventoStripe(stripe, e2), await processarEventoStripe(stripe, e1)];
    const loja = await prisma.tenantRegistry.findUniqueOrThrow({ where: { clientId: client.id } });
    const jobs = await prisma.provisioningJob.count({ where: { tenantId: loja.id } });
    console.log(`Loja ${l.rotulo}: ${loja.id} | eventos repetidos recusados: ${r.filter((x) => x.repetido).length} | trabalhos de provisionamento: ${jobs} | status: ${loja.status}`);
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
