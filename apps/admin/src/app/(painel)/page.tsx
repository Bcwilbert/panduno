import { prisma } from "@/lib/db";

export const metadata = { title: "Painel" };

const seteDiasAtras = () => new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

export default async function Dashboard() {
  const desde = seteDiasAtras();
  const [novos, total, ultimos7] = await Promise.all([
    prisma.lead.count({ where: { status: "NOVO" } }),
    prisma.lead.count(),
    prisma.lead.count({ where: { createdAt: { gte: desde } } }),
  ]);
  const cards = [
    { rotulo: "Leads novos", valor: novos, dica: "ainda sem contato" },
    { rotulo: "Total de leads", valor: total, dica: "desde o início" },
    { rotulo: "Últimos 7 dias", valor: ultimos7, dica: "leads recebidos" },
  ];
  return (
    <div>
      <h1 className="mb-6 text-2xl">Painel</h1>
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
