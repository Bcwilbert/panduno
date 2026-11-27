import Link from "next/link";
import { prisma } from "@/lib/db";
import { exigirAcesso } from "@/lib/sessao";
import { podeEditar } from "@/lib/permissoes";
import { precoPorExtenso, STATUS_COM_ACESSO } from "@/lib/assinaturas";
import { Cabecalho, VazioExplicado } from "@/components/cabecalho";
import { Pill } from "@/components/pill";
import { BotaoSincronizar } from "./botao-sincronizar";

export const metadata = { title: "Planos" };

export default async function PlanosPage() {
  const eu = await exigirAcesso("planos");
  const edita = podeEditar(eu.role, "planos");
  const planos = await prisma.plan.findMany({
    orderBy: [{ ativo: "desc" }, { precoCentavos: "asc" }],
    // Só assinaturas vivas contam; as canceladas não entram.
    include: { _count: { select: { subscriptions: { where: { status: { in: STATUS_COM_ACESSO } } } } } },
  });
  return (
    <>
      <Cabecalho titulo="Planos" subtitulo="O que o Panduno vende, por quanto, e se já está ligado à Stripe.">
        {edita && <Link href="/planos/novo" className="btn-cta">Novo plano</Link>}
      </Cabecalho>
      <div className="cartao overflow-x-auto !rounded-3xl !px-6 !py-2">
        <table className="tabela">
          <thead>
            <tr>
              <th>Plano</th>
              <th>Preço</th>
              <th>Teste grátis</th>
              <th>Fidelidade</th>
              <th>Assinaturas</th>
              <th>Situação</th>
              <th>Stripe</th>
              {edita && <th><span className="sr-only">Ações</span></th>}
            </tr>
          </thead>
          <tbody>
            {planos.length === 0 && (
              <tr>
                <td colSpan={edita ? 8 : 7}>
                  <VazioExplicado titulo="Nenhum plano cadastrado">
                    {edita ? "Crie o primeiro plano para que ele apareça na página de assinatura e na Stripe." : "Peça a quem cuida do financeiro para cadastrar o primeiro plano."}
                  </VazioExplicado>
                </td>
              </tr>
            )}
            {planos.map((p) => (
              <tr key={p.id}>
                <td className="font-semibold">
                  {p.nome} {p.destaque && <Pill tom="mel" className="ml-1 !py-0 !text-[11px]">destaque</Pill>}
                  <div className="font-mono text-xs font-normal text-suave">{p.slug}</div>
                </td>
                <td>{precoPorExtenso(p.precoCentavos, p.intervalo)}</td>
                <td>{p.trialDias > 0 ? `${p.trialDias} dias` : "—"}</td>
                <td>{p.fidelidadeMeses > 0 ? `${p.fidelidadeMeses} meses` : "—"}</td>
                <td>{p._count.subscriptions}</td>
                <td><Pill tom={p.ativo ? "verde" : "bege"}>{p.ativo ? "Ativo" : "Inativo"}</Pill></td>
                <td>
                  {p.stripePriceId ? <span className="text-sm text-suave">sincronizado</span> : edita ? <BotaoSincronizar id={p.id} /> : <span className="text-sm text-suave">não sincronizado</span>}
                </td>
                {edita && <td className="text-right"><Link href={`/planos/${p.id}`} className="link-forte">Editar</Link></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
