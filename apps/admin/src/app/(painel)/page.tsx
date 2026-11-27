import { prisma } from "@/lib/db";
import { formatarReais } from "@/lib/assinaturas";

export const metadata = { title: "Painel" };

const seteDiasAtras = () => new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

export default async function Dashboard() {
  const desde = seteDiasAtras();
  const [novos, total, ultimos7, ativas, emTeste, inadimplentes, receita] = await Promise.all([
    prisma.lead.count({ where: { status: "NOVO" } }),
    prisma.lead.count(),
    prisma.lead.count({ where: { createdAt: { gte: desde } } }),
    prisma.subscription.count({ where: { status: "ACTIVE" } }),
    prisma.subscription.count({ where: { status: "TRIALING" } }),
    prisma.subscription.count({ where: { status: "PAST_DUE" } }),
    prisma.subscription.findMany({ where: { status: "ACTIVE" }, select: { plan: { select: { precoCentavos: true, intervalo: true } } } }),
  ]);
  // MRR estimado: só assinaturas ACTIVE (teste ainda não paga); plano anual entra dividido por 12.
  const mrr = receita.reduce((t, s) => t + (s.plan.intervalo === "YEAR" ? s.plan.precoCentavos / 12 : s.plan.precoCentavos), 0);
  const cards = [
    { rotulo: "Leads novos", valor: novos, dica: "ainda sem contato" },
    { rotulo: "Total de leads", valor: total, dica: "desde o início" },
    { rotulo: "Últimos 7 dias", valor: ultimos7, dica: "leads recebidos" },
  ];
  const cobranca = [
    { rotulo: "Assinaturas ativas", valor: ativas, dica: "pagando" },
    { rotulo: "Em teste", valor: emTeste, dica: "teste grátis em andamento" },
    { rotulo: "Inadimplentes", valor: inadimplentes, dica: "cobrança falhou, Stripe tentando de novo" },
    { rotulo: "MRR estimado", valor: formatarReais(Math.round(mrr)), dica: "receita mensal das assinaturas ativas" },
  ];
  return (
    <div>
      <h1 className="mb-6 text-2xl">Painel</h1>
      <h2 className="mb-3 text-lg">Cobrança</h2>
      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cobranca.map((c) => (
          <div key={c.rotulo} className="cartao border-t-4 border-t-salvia">
            <p className="text-sm text-espresso/70">{c.rotulo}</p>
            <p className="font-titulo mt-1 text-4xl font-semibold">{c.valor}</p>
            <p className="mt-1 text-xs text-espresso/60">{c.dica}</p>
          </div>
        ))}
      </div>
      <h2 className="mb-3 text-lg">Leads</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        {cards.map((c) => (
          <div key={c.rotulo} className="cartao border-t-4 border-t-mel">
            <p className="text-sm text-espresso/70">{c.rotulo}</p>
            <p className="font-titulo mt-1 text-4xl font-semibold">{c.valor}</p>
            <p className="mt-1 text-xs text-espresso/60">{c.dica}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
