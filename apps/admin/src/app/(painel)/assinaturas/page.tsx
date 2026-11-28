import Link from "next/link";
import { prisma } from "@/lib/db";
import { exigirAcesso } from "@/lib/sessao";
import { formatarDia, precoPorExtenso, rotuloStatus, STATUS_ASSINATURA } from "@/lib/assinaturas";
import { linkDashboard } from "@/lib/stripe";
import { Cabecalho, VazioExplicado } from "@/components/cabecalho";
import { Pill } from "@/components/pill";
import type { SubscriptionStatus } from "@/generated/prisma/enums";

export const metadata = { title: "Assinaturas" };

export default async function AssinaturasPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await exigirAcesso("assinaturas");
  const { status = "" } = await searchParams;
  const filtro = STATUS_ASSINATURA.find((s) => s.valor === status)?.valor as SubscriptionStatus | undefined;
  const lista = await prisma.subscription.findMany({
    where: { client: { modelo: false }, ...(filtro ? { status: filtro } : {}) },
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { client: true, plan: true },
  });
  const links = new Map(await Promise.all(lista.filter((s) => s.stripeSubscriptionId).map(async (s) => [s.id, await linkDashboard(`subscriptions/${s.stripeSubscriptionId}`)] as const)));
  const chip = (ativo: boolean) =>
    `inline-flex h-9 items-center rounded-full border-2 px-4 text-sm font-semibold transition ${ativo ? "border-espresso bg-espresso text-marfim" : "border-borda bg-white hover:bg-marfim"}`;
  return (
    <>
      <Cabecalho titulo="Assinaturas" subtitulo="Quem está pagando, em teste ou com cobrança atrasada." />
      <nav aria-label="Filtrar por situação" className="flex flex-wrap gap-2">
        <Link href="/assinaturas" className={chip(!filtro)}>Todas</Link>
        {STATUS_ASSINATURA.map((s) => (
          <Link key={s.valor} href={`/assinaturas?status=${s.valor}`} className={chip(filtro === s.valor)}>{s.rotulo}</Link>
        ))}
      </nav>
      <div className="cartao overflow-x-auto !rounded-3xl !px-6 !py-2">
        <table className="tabela">
          <thead>
            <tr>
              <th>Cliente</th>
              <th>Plano</th>
              <th>Situação</th>
              <th>Fim do teste</th>
              <th>Próxima cobrança</th>
              <th>Stripe</th>
            </tr>
          </thead>
          <tbody>
            {lista.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <VazioExplicado titulo={filtro ? "Nenhuma assinatura com esta situação" : "Ainda não há assinaturas"}>
                    {filtro ? "Escolha outra situação acima para ver as demais." : "Elas aparecem aqui quando um cliente conclui o checkout em /assinar."}
                  </VazioExplicado>
                </td>
              </tr>
            )}
            {lista.map((s) => {
              const st = rotuloStatus(s.status);
              return (
                <tr key={s.id}>
                  <td className="font-semibold"><Link href={`/clientes/${s.clientId}`} className="underline decoration-espresso/30 hover:decoration-espresso">{s.client.nome}</Link></td>
                  <td>{s.plan.nome}<div className="text-sm text-suave">{precoPorExtenso(s.plan.precoCentavos, s.plan.intervalo)}</div></td>
                  <td>
                    <Pill tom={st.tom}>{st.rotulo}</Pill>
                    {s.cancelAtPeriodEnd && s.status !== "CANCELED" && <div className="mt-1 text-sm text-suave">cancela no fim do período</div>}
                  </td>
                  <td>{formatarDia(s.trialEndsAt)}</td>
                  <td>{s.status === "CANCELED" || s.cancelAtPeriodEnd ? "—" : formatarDia(s.currentPeriodEnd)}</td>
                  <td>{links.get(s.id) ? <a href={links.get(s.id)} target="_blank" rel="noopener noreferrer" className="link-forte text-sm">abrir</a> : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
