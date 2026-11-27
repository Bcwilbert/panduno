import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getSessao } from "@/lib/sessao";
import { formatarData, formatarWhatsapp } from "@/lib/leads";
import { formatarDia, formatarReais, rotuloStatus, sufixoIntervalo } from "@/lib/assinaturas";
import { linkDashboard } from "@/lib/stripe";
import { BotaoPortal } from "./botao-portal";

export const metadata = { title: "Cliente" };

export default async function ClientePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [eu, c] = await Promise.all([
    getSessao(),
    prisma.client.findUnique({ where: { id }, include: { subscriptions: { orderBy: { createdAt: "desc" }, include: { plan: true } } } }),
  ]);
  if (!c) notFound();
  const stripeUrl = c.stripeCustomerId ? await linkDashboard(`customers/${c.stripeCustomerId}`) : null;
  const dados: [string, React.ReactNode][] = [
    ["Responsável", c.contato],
    ["E-mail", c.email ?? "—"],
    ["WhatsApp", formatarWhatsapp(c.whatsapp)],
    ["CNPJ", c.cnpj ?? "—"],
    ["Cliente desde", formatarData(c.createdAt)],
    ["Stripe", stripeUrl ? <a key="s" href={stripeUrl} target="_blank" rel="noopener noreferrer" className="underline">{c.stripeCustomerId}</a> : "ainda sem cadastro"],
  ];
  return (
    <div className="space-y-6">
      <div>
        <Link href="/clientes" className="text-sm text-espresso/60 hover:underline">← Clientes</Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl">{c.nome}</h1>
          <span className={`rounded px-2 py-0.5 text-xs font-medium ${c.acessoLiberado ? "bg-salvia/40" : "bg-terracota/20 text-terracota"}`}>
            Acesso {c.acessoLiberado ? "liberado" : "bloqueado"}
          </span>
        </div>
      </div>

      <dl className="cartao grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
        {dados.map(([k, v]) => (
          <div key={k}><dt className="text-xs text-espresso/60">{k}</dt><dd className="font-medium">{v}</dd></div>
        ))}
      </dl>

      <section className="space-y-3">
        <h2 className="text-lg">Assinaturas</h2>
        <div className="overflow-x-auto rounded-xl border border-espresso/10 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-marfim text-xs uppercase tracking-wide text-espresso/70">
              <tr>
                <th className="px-4 py-3">Plano</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Fim do teste</th>
                <th className="px-4 py-3">Próxima cobrança</th>
                <th className="px-4 py-3">Obs.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-espresso/10">
              {c.subscriptions.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-espresso/60">Sem assinaturas.</td></tr>}
              {c.subscriptions.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 font-medium">{s.plan.nome}<div className="text-xs font-normal text-espresso/60">{formatarReais(s.plan.precoCentavos)}{sufixoIntervalo(s.plan.intervalo)}</div></td>
                  <td className="px-4 py-3"><span className={`rounded px-2 py-0.5 text-xs font-medium ${rotuloStatus(s.status).cor}`}>{rotuloStatus(s.status).rotulo}</span></td>
                  <td className="px-4 py-3">{formatarDia(s.trialEndsAt)}</td>
                  <td className="px-4 py-3">{s.status === "CANCELED" || s.cancelAtPeriodEnd ? "—" : formatarDia(s.currentPeriodEnd)}</td>
                  <td className="px-4 py-3 text-xs text-espresso/70">{s.cancelAtPeriodEnd && s.status !== "CANCELED" ? `Cancela em ${formatarDia(s.currentPeriodEnd)}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {eu && eu.role !== "SUPPORT" && c.stripeCustomerId && (
        <section className="cartao space-y-2">
          <h2 className="text-lg">Portal do cliente</h2>
          <p className="text-sm text-espresso/70">Gera um link da Stripe onde o cliente troca o cartão, vê as faturas ou cancela. Envie por WhatsApp se ele pedir.</p>
          <BotaoPortal clientId={c.id} />
        </section>
      )}
    </div>
  );
}
