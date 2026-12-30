import { headers } from "next/headers";
import Link from "next/link";
import type { Lead } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { exigirAcesso } from "@/lib/sessao";
import { filtroLeads, formatarData, formatarWhatsapp, STATUS_ABERTOS, STATUS_LEAD } from "@/lib/leads";
import { ehCelular, enderecoWhatsapp, INTERESSE_CHECKLIST, mensagemChecklist, META_CHAMADOS_DIA } from "@/lib/contato";
import { chamadosHoje, situacoes } from "@/lib/contato-dados";
import { diasEntre, paraInputLocal } from "@/lib/datas";
import { Cabecalho, VazioExplicado } from "@/components/cabecalho";
import { Pill } from "@/components/pill";
import { Contato, Notas, StatusEDemo } from "./controles";

export const metadata = { title: "Leads" };

const POR_PAGINA = 20;

type Busca = { q?: string; status?: string; pagina?: string };

type CodigosDoAnuncio = Pick<Lead, "utmSource" | "utmMedium" | "utmCampaign" | "utmContent">;

// Na lista aparece a peça (ou o código mais específico que veio); os quatro códigos abrem no detalhe.
function Origem({ lead: l }: { lead: CodigosDoAnuncio }) {
  const resumo = l.utmContent ?? l.utmCampaign ?? l.utmSource ?? l.utmMedium;
  if (!resumo) return "—";
  const codigos = [["Peça", l.utmContent], ["Campanha", l.utmCampaign], ["Fonte", l.utmSource], ["Meio", l.utmMedium]];
  return (
    <details>
      <summary className="cursor-pointer wrap-anywhere font-semibold text-espresso">{resumo}</summary>
      <dl className="mt-1.5 text-[13px]">
        {codigos.map(([rotulo, valor]) => (
          <div key={rotulo} className="flex gap-1.5">
            <dt>{rotulo}:</dt>
            <dd className="wrap-anywhere">{valor ?? "—"}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Busca> }) {
  await exigirAcesso("leads");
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
  const [porNumero, hoje, cabecalhos] = await Promise.all([situacoes(leads.map((l) => l.whatsapp)), chamadosHoje(), headers()]);
  const celular = ehCelular(cabecalhos.get("user-agent"));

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

  const agora = new Date();
  return (
    <>
      <Cabecalho titulo="Leads" subtitulo={`${total} ${total === 1 ? "pessoa pediu" : "pessoas pediram"} para conhecer o Panduno. Acompanhe em que pé está cada conversa.`}>
        <a href={exportar} className="btn-sec">Exportar CSV</a>
      </Cabecalho>

      <p className="font-semibold">Chamados hoje: {hoje} de {META_CHAMADOS_DIA}</p>

      <form className="flex flex-wrap gap-2" action="/leads">
        <input name="q" defaultValue={q} placeholder="Buscar por nome, restaurante ou WhatsApp" aria-label="Buscar leads" className="campo max-w-sm" />
        <select name="status" defaultValue={status} className="campo w-auto" aria-label="Filtrar por status">
          <option value="">Todos os status</option>
          {STATUS_LEAD.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
        </select>
        <button className="btn">Filtrar</button>
        {(q || status) && <Link href="/leads" className="btn-sec">Limpar</Link>}
      </form>

      <div className="cartao overflow-x-auto !rounded-3xl !px-6 !py-2">
        <table className="tabela">
          <thead>
            <tr>
              <th>Recebido</th>
              <th>Contato</th>
              <th>Restaurante</th>
              <th>Interesse</th>
              <th>Anúncio</th>
              <th>Status</th>
              <th>Notas</th>
            </tr>
          </thead>
          <tbody>
            {leads.length === 0 && (
              <tr>
                <td colSpan={7}>
                  <VazioExplicado titulo={q || status ? "Nenhum lead com esse filtro" : "Ainda não chegou nenhum lead"}>
                    {q || status
                      ? "Tente outra busca ou limpe o filtro para ver todos."
                      : "Eles aparecem aqui assim que alguém preenche o formulário do site do Panduno."}
                  </VazioExplicado>
                </td>
              </tr>
            )}
            {leads.map((l) => {
              const parado = diasEntre(agora, l.statusAtualizadoEm ?? l.updatedAt);
              const situacao = porNumero.get(l.whatsapp)!;
              const checklist = l.interesse === INTERESSE_CHECKLIST;
              const aberto = STATUS_ABERTOS.includes(l.status);
              return (
                <tr key={l.id} className="align-top">
                  <td className="whitespace-nowrap text-suave">{formatarData(l.createdAt)}</td>
                  <td>
                    <p className="font-semibold">{l.nome}</p>
                    {checklist || situacao === "parou" ? (
                      <span className="whitespace-nowrap text-suave">{formatarWhatsapp(l.whatsapp)}</span>
                    ) : (
                      <a className="whitespace-nowrap text-suave underline-offset-2 hover:underline" href={`https://wa.me/55${l.whatsapp}`} target="_blank" rel="noreferrer">
                        {formatarWhatsapp(l.whatsapp)}
                      </a>
                    )}
                    <Contato
                      id={l.id}
                      situacao={situacao}
                      comTexto={checklist ? enderecoWhatsapp({ whatsapp: l.whatsapp, celular, texto: mensagemChecklist(l.nome) }) : undefined}
                      semTexto={enderecoWhatsapp({ whatsapp: l.whatsapp, celular })}
                    />
                  </td>
                  <td>{l.restaurante || "—"}</td>
                  <td className="text-suave">{l.interesse ?? "—"}</td>
                  <td className="text-suave"><Origem lead={l} /></td>
                  <td>
                    <StatusEDemo id={l.id} status={l.status} demoEm={l.demoEm ? paraInputLocal(l.demoEm) : ""} />
                    {aberto && parado >= 3 && (
                      <Pill tom={parado >= 7 ? "vermelho" : "mel"} className="mt-1.5 !text-xs">Parado há {parado} dias</Pill>
                    )}
                  </td>
                  <td><Notas id={l.id} notas={l.notas ?? ""} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {paginas > 1 && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-suave">Página {pagina} de {paginas}</span>
          <div className="flex gap-2">
            {pagina > 1 && <Link href={qs(pagina - 1)} className="btn-sec">Anterior</Link>}
            {pagina < paginas && <Link href={qs(pagina + 1)} className="btn-sec">Próxima</Link>}
          </div>
        </div>
      )}
    </>
  );
}
