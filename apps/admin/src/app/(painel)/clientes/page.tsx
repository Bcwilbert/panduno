import Link from "next/link";
import { prisma } from "@/lib/db";
import { formatarWhatsapp } from "@/lib/leads";
import { rotuloStatus } from "@/lib/assinaturas";

export const metadata = { title: "Clientes" };

export default async function ClientesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const termo = q.trim();
  const clientes = await prisma.client.findMany({
    where: termo
      ? { OR: [{ nome: { contains: termo, mode: "insensitive" } }, { contato: { contains: termo, mode: "insensitive" } }, { email: { contains: termo, mode: "insensitive" } }] }
      : {},
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { subscriptions: { orderBy: { createdAt: "desc" }, take: 1, include: { plan: true } } },
  });
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Clientes</h1>
      <form className="flex gap-2">
        <input name="q" defaultValue={q} placeholder="Buscar por restaurante, responsável ou e-mail" className="campo max-w-md" />
        <button className="btn-sec">Buscar</button>
      </form>
      <div className="overflow-x-auto rounded-xl border border-espresso/10 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-marfim text-xs uppercase tracking-wide text-espresso/70">
            <tr>
              <th className="px-4 py-3">Restaurante</th>
              <th className="px-4 py-3">Responsável</th>
              <th className="px-4 py-3">WhatsApp</th>
              <th className="px-4 py-3">Plano</th>
              <th className="px-4 py-3">Assinatura</th>
              <th className="px-4 py-3">Acesso</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-espresso/10">
            {clientes.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-espresso/60">Nenhum cliente ainda. Eles aparecem aqui quando alguém inicia uma assinatura em /assinar.</td></tr>
            )}
            {clientes.map((c) => {
              const s = c.subscriptions[0];
              return (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-medium"><Link href={`/clientes/${c.id}`} className="underline decoration-espresso/30 hover:decoration-espresso">{c.nome}</Link></td>
                  <td className="px-4 py-3">{c.contato}<div className="text-xs text-espresso/60">{c.email}</div></td>
                  <td className="px-4 py-3">{formatarWhatsapp(c.whatsapp)}</td>
                  <td className="px-4 py-3">{s?.plan.nome ?? "—"}</td>
                  <td className="px-4 py-3">{s ? <span className={`rounded px-2 py-0.5 text-xs font-medium ${rotuloStatus(s.status).cor}`}>{rotuloStatus(s.status).rotulo}</span> : "—"}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded px-2 py-0.5 text-xs font-medium ${c.acessoLiberado ? "bg-salvia/40" : "bg-terracota/20 text-terracota"}`}>{c.acessoLiberado ? "Liberado" : "Bloqueado"}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
