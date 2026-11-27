import Link from "next/link";
import { prisma } from "@/lib/db";
import { formatarDia, formatarReais, rotuloStatus, STATUS_ASSINATURA, sufixoIntervalo } from "@/lib/assinaturas";
import { linkDashboard } from "@/lib/stripe";
import type { SubscriptionStatus } from "@/generated/prisma/enums";

export const metadata = { title: "Assinaturas" };

export default async function AssinaturasPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "" } = await searchParams;
  const filtro = STATUS_ASSINATURA.find((s) => s.valor === status)?.valor as SubscriptionStatus | undefined;
  const lista = await prisma.subscription.findMany({
    where: filtro ? { status: filtro } : {},
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { client: true, plan: true },
  });
  const links = new Map(await Promise.all(lista.filter((s) => s.stripeSubscriptionId).map(async (s) => [s.id, await linkDashboard(`subscriptions/${s.stripeSubscriptionId}`)] as const)));
  const chip = (ativo: boolean) => `rounded-full border px-3 py-1 text-xs font-medium ${ativo ? "border-espresso bg-espresso text-marfim" : "border-espresso/25 bg-white hover:bg-marfim"}`;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Assinaturas</h1>
      <div className="flex flex-wrap gap-2">
        <Link href="/assinaturas" className={chip(!filtro)}>Todas</Link>
        {STATUS_ASSINATURA.map((s) => (
          <Link key={s.valor} href={`/assinaturas?status=${s.valor}`} className={chip(filtro === s.valor)}>{s.rotulo}</Link>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl border border-espresso/10 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-marfim text-xs uppercase tracking-wide text-espresso/70">
            <tr>
              <th className="px-4 py-3">Cliente</th>
              <th className="px-4 py-3">Plano</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Fim do teste</th>
              <th className="px-4 py-3">Próxima cobrança</th>
              <th className="px-4 py-3">Stripe</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-espresso/10">
            {lista.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-espresso/60">Nenhuma assinatura{filtro ? " com este status" : " ainda"}.</td></tr>}
            {lista.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-3 font-medium"><Link href={`/clientes/${s.clientId}`} className="underline decoration-espresso/30 hover:decoration-espresso">{s.client.nome}</Link></td>
                <td className="px-4 py-3">{s.plan.nome}<div className="text-xs text-espresso/60">{formatarReais(s.plan.precoCentavos)}{sufixoIntervalo(s.plan.intervalo)}</div></td>
                <td className="px-4 py-3">
                  <span className={`rounded px-2 py-0.5 text-xs font-medium ${rotuloStatus(s.status).cor}`}>{rotuloStatus(s.status).rotulo}</span>
                  {s.cancelAtPeriodEnd && s.status !== "CANCELED" && <div className="mt-1 text-xs text-espresso/60">cancela no fim do período</div>}
                </td>
                <td className="px-4 py-3">{formatarDia(s.trialEndsAt)}</td>
                <td className="px-4 py-3">{s.status === "CANCELED" || s.cancelAtPeriodEnd ? "—" : formatarDia(s.currentPeriodEnd)}</td>
                <td className="px-4 py-3">{links.get(s.id) ? <a href={links.get(s.id)} target="_blank" rel="noopener noreferrer" className="text-xs underline">abrir</a> : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
