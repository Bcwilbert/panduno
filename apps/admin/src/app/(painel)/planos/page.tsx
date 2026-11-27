import Link from "next/link";
import { prisma } from "@/lib/db";
import { exigirGestor } from "@/lib/sessao";
import { formatarReais, sufixoIntervalo } from "@/lib/assinaturas";
import { BotaoSincronizar } from "./botao-sincronizar";

export const metadata = { title: "Planos" };

export default async function PlanosPage() {
  await exigirGestor();
  const planos = await prisma.plan.findMany({
    orderBy: [{ ativo: "desc" }, { precoCentavos: "asc" }],
    include: { _count: { select: { subscriptions: true } } },
  });
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl">Planos</h1>
        <Link href="/planos/novo" className="btn">Novo plano</Link>
      </div>
      <div className="overflow-x-auto rounded-xl border border-espresso/10 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-marfim text-xs uppercase tracking-wide text-espresso/70">
            <tr>
              <th className="px-4 py-3">Plano</th>
              <th className="px-4 py-3">Preço</th>
              <th className="px-4 py-3">Teste</th>
              <th className="px-4 py-3">Assinaturas</th>
              <th className="px-4 py-3">Situação</th>
              <th className="px-4 py-3">Stripe</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-espresso/10">
            {planos.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-6 text-center text-espresso/60">Nenhum plano cadastrado.</td></tr>
            )}
            {planos.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3 font-medium">
                  {p.nome} {p.destaque && <span className="ml-1 rounded bg-mel/60 px-1.5 text-[10px] font-semibold">destaque</span>}
                  <div className="font-mono text-xs font-normal text-espresso/60">{p.slug}</div>
                </td>
                <td className="px-4 py-3">{formatarReais(p.precoCentavos)}{sufixoIntervalo(p.intervalo)}</td>
                <td className="px-4 py-3">{p.trialDias > 0 ? `${p.trialDias} dias` : "—"}</td>
                <td className="px-4 py-3">{p._count.subscriptions}</td>
                <td className="px-4 py-3">
                  <span className={`rounded px-2 py-0.5 text-xs font-medium ${p.ativo ? "bg-salvia/40" : "bg-espresso/10"}`}>{p.ativo ? "Ativo" : "Inativo"}</span>
                </td>
                <td className="px-4 py-3">
                  {p.stripePriceId ? <span className="text-xs text-espresso/70">sincronizado</span> : <BotaoSincronizar id={p.id} />}
                </td>
                <td className="px-4 py-3 text-right"><Link href={`/planos/${p.id}`} className="btn-sec py-1 text-xs">Editar</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
