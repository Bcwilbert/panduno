import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { exigirAcesso } from "@/lib/sessao";
import { podeEditar } from "@/lib/permissoes";
import { formatarData, formatarWhatsapp } from "@/lib/leads";
import { formatarDia, precoPorExtenso, rotuloStatus } from "@/lib/assinaturas";
import { linkDashboard } from "@/lib/stripe";
import { STATUS_LOJA } from "@/lib/lojas";
import { Cabecalho, VazioExplicado } from "@/components/cabecalho";
import { Pill } from "@/components/pill";
import { BotaoPortal } from "./botao-portal";

export const metadata = { title: "Cliente" };

export default async function ClientePage({ params }: { params: Promise<{ id: string }> }) {
  const eu = await exigirAcesso("clientes");
  const { id } = await params;
  const c = await prisma.client.findUnique({ where: { id }, include: { tenantRegistry: true, subscriptions: { orderBy: { createdAt: "desc" }, include: { plan: true } } } });
  if (!c) notFound();
  const stripeUrl = c.stripeCustomerId ? await linkDashboard(`customers/${c.stripeCustomerId}`) : null;
  const dados: [string, React.ReactNode][] = [
    ["Responsável", c.contato],
    ["E-mail", c.email ?? "—"],
    ["WhatsApp", formatarWhatsapp(c.whatsapp)],
    ["CNPJ", c.cnpj ?? "—"],
    ["Loja", c.tenantRegistry ? <span key="l"><Pill tom={STATUS_LOJA[c.tenantRegistry.status].tom}>{STATUS_LOJA[c.tenantRegistry.status].rotulo}</Pill> <span className="ml-1 text-sm font-normal text-suave">{c.tenantRegistry.id}</span></span> : "ainda sem loja"],
    ["Stripe", stripeUrl ? <a key="s" href={stripeUrl} target="_blank" rel="noopener noreferrer" className="underline">{c.stripeCustomerId}</a> : "ainda sem cadastro"],
  ];
  return (
    <>
      <div>
        <Link href="/clientes" className="text-sm text-suave hover:underline">← Clientes</Link>
      </div>
      <Cabecalho titulo={c.nome} subtitulo={`Cliente desde ${formatarData(c.createdAt)}`}>
        {c.modelo && <Pill tom="mel" className="h-8">Loja modelo</Pill>}
        <Pill tom={c.acessoLiberado ? "verde" : "vermelho"} className="h-8">Acesso {c.acessoLiberado ? "liberado" : "bloqueado"}</Pill>
      </Cabecalho>

      <dl className="cartao grid gap-x-8 gap-y-4 !rounded-3xl text-[15px] sm:grid-cols-2">
        {dados.map(([k, v]) => (
          <div key={k}><dt className="text-[13px] font-semibold text-suave">{k}</dt><dd className="font-semibold">{v}</dd></div>
        ))}
      </dl>

      <section className="cartao flex flex-col gap-3 !rounded-3xl">
        <h2 className="text-[22px]">Assinaturas</h2>
        <div className="overflow-x-auto">
          <table className="tabela">
            <thead>
              <tr>
                <th>Plano</th>
                <th>Situação</th>
                <th>Fim do teste</th>
                <th>Próxima cobrança</th>
                <th>Observação</th>
              </tr>
            </thead>
            <tbody>
              {c.subscriptions.length === 0 && (
                <tr><td colSpan={5}><VazioExplicado titulo="Sem assinaturas">{c.modelo ? "Loja modelo: não tem assinatura nem cobrança. Os módulos são cortesia." : "Este cliente ainda não tem assinatura. Ela aparece aqui quando o checkout for concluído."}</VazioExplicado></td></tr>
              )}
              {c.subscriptions.map((s) => {
                const st = rotuloStatus(s.status);
                return (
                  <tr key={s.id}>
                    <td className="font-semibold">{s.plan.nome}<div className="text-sm font-normal text-suave">{precoPorExtenso(s.plan.precoCentavos, s.plan.intervalo)}</div></td>
                    <td><Pill tom={st.tom}>{st.rotulo}</Pill></td>
                    <td>{formatarDia(s.trialEndsAt)}</td>
                    <td>{s.status === "CANCELED" || s.cancelAtPeriodEnd ? "—" : formatarDia(s.currentPeriodEnd)}</td>
                    <td className="text-sm text-suave">{s.cancelAtPeriodEnd && s.status !== "CANCELED"
                        ? `Cancela em ${formatarDia(s.currentPeriodEnd)}`
                        : s.fidelidadeAte && s.status !== "CANCELED" && s.fidelidadeAte > new Date()
                          ? `Fidelidade até ${formatarDia(s.fidelidadeAte)}`
                          : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {podeEditar(eu.role, "clientes") && c.stripeCustomerId && (
        <section className="cartao flex flex-col gap-2 !rounded-3xl">
          <h2 className="text-[22px]">Portal do cliente</h2>
          <p className="text-[15px] text-suave">Gera um link da Stripe onde o cliente troca o cartão, vê as faturas ou cancela. Envie por WhatsApp se ele pedir.</p>
          <BotaoPortal clientId={c.id} />
        </section>
      )}
    </>
  );
}
