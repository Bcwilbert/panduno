import Link from "next/link";
import { prisma } from "@/lib/db";
import { filtroLeads, formatarData, formatarWhatsapp, STATUS_LEAD } from "@/lib/leads";
import { Notas, SeletorStatus } from "./controles";

export const metadata = { title: "Leads" };

const POR_PAGINA = 20;

type Busca = { q?: string; status?: string; pagina?: string };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Busca> }) {
  const sp = await searchParams;
  const q = sp.q ?? "";
  const status = sp.status ?? "";
  const where = filtroLeads(q, status);
  const total = await prisma.lead.count({ where });
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const pagina = Math.min(paginas, Math.max(1, Number.parseInt(sp.pagina ?? "1", 10) || 1));
  const leads = await prisma.lead.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: (pagina - 1) * POR_PAGINA,
    take: POR_PAGINA,
  });

  const qs = (p: number) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (status) u.set("status", status);
    if (p > 1) u.set("pagina", String(p));
    const s = u.toString();
    return s ? `/leads?${s}` : "/leads";
  };
  const exportar = (() => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (status) u.set("status", status);
    return `/api/leads/export?${u.toString()}`;
  })();

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">Leads <span className="text-base font-normal text-espresso/60">({total})</span></h1>
        <a href={exportar} className="btn-sec">Exportar CSV</a>
      </div>

      <form className="mb-5 flex flex-wrap gap-2" action="/leads">
        <input name="q" defaultValue={q} placeholder="Buscar por nome, restaurante ou WhatsApp" className="campo max-w-sm" />
        <select name="status" defaultValue={status} className="campo w-auto" aria-label="Filtrar por status">
          <option value="">Todos os status</option>
          {STATUS_LEAD.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
        </select>
        <button className="btn">Filtrar</button>
        {(q || status) && <Link href="/leads" className="btn-sec">Limpar</Link>}
      </form>

      <div className="overflow-x-auto rounded-xl border border-espresso/10 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-marfim text-xs uppercase tracking-wide text-espresso/70">
            <tr>
              <th className="px-4 py-3">Recebido</th>
              <th className="px-4 py-3">Contato</th>
              <th className="px-4 py-3">Restaurante</th>
              <th className="px-4 py-3">Interesse</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Notas</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-espresso/10">
            {leads.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-espresso/60">Nenhum lead encontrado.</td></tr>
            )}
            {leads.map((l) => (
              <tr key={l.id} className="align-top">
                <td className="whitespace-nowrap px-4 py-3 text-espresso/70">{formatarData(l.createdAt)}</td>
                <td className="px-4 py-3">
                  <p className="font-medium">{l.nome}</p>
                  <a className="text-espresso/70 underline-offset-2 hover:underline" href={`https://wa.me/55${l.whatsapp}`} target="_blank" rel="noreferrer">
                    {formatarWhatsapp(l.whatsapp)}
                  </a>
                </td>
                <td className="px-4 py-3">{l.restaurante}</td>
                <td className="px-4 py-3 text-espresso/70">{l.interesse ?? "—"}</td>
                <td className="px-4 py-3"><SeletorStatus id={l.id} status={l.status} /></td>
                <td className="px-4 py-3"><Notas id={l.id} notas={l.notas ?? ""} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {paginas > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="text-espresso/70">Página {pagina} de {paginas}</span>
          <div className="flex gap-2">
            {pagina > 1 && <Link href={qs(pagina - 1)} className="btn-sec">Anterior</Link>}
            {pagina < paginas && <Link href={qs(pagina + 1)} className="btn-sec">Próxima</Link>}
          </div>
        </div>
      )}
    </div>
  );
}
