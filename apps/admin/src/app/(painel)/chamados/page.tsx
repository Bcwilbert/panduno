import Link from "next/link";
import { exigirAcesso } from "@/lib/sessao";
import { codigoDoChamado, infoStatus, ROTULO_TIPO_CHAMADO, STATUS_CHAMADO, statusValido, CHAMADOS_POR_PAGINA, tituloDoChamado } from "@/lib/chamados";
import { contagemPorStatus, listarChamados } from "@/lib/chamados-dados";
import { quando } from "@/lib/datas";
import { Cabecalho, VazioExplicado } from "@/components/cabecalho";
import { Pill } from "@/components/pill";

export const metadata = { title: "Chamados" };

type Busca = { q?: string; status?: string; pagina?: string };

export default async function ChamadosPage({ searchParams }: { searchParams: Promise<Busca> }) {
  await exigirAcesso("chamados");
  const sp = await searchParams;
  const q = sp.q ?? "";
  const status = statusValido(sp.status) ? sp.status : undefined;
  const pagina = Math.max(1, Number.parseInt(sp.pagina ?? "1", 10) || 1);
  const [{ itens, total }, contagem] = await Promise.all([listarChamados({ status, q, pagina }), contagemPorStatus()]);
  const paginas = Math.max(1, Math.ceil(total / CHAMADOS_POR_PAGINA));
  const totalGeral = Object.values(contagem).reduce((a, b) => a + b, 0);

  const href = (p: { status?: string; pagina?: number }) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    const st = "status" in p ? p.status : status;
    if (st) u.set("status", st);
    if (p.pagina && p.pagina > 1) u.set("pagina", String(p.pagina));
    const s = u.toString();
    return s ? `/chamados?${s}` : "/chamados";
  };
  const agora = new Date();
  const abas = [{ valor: undefined as string | undefined, rotulo: "Todos", n: totalGeral }, ...STATUS_CHAMADO.map((s) => ({ valor: s.valor as string | undefined, rotulo: s.rotulo, n: contagem[s.valor] ?? 0 }))];

  return (
    <>
      <Cabecalho titulo="Chamados" subtitulo="Pedidos de ajuda, dúvidas e sugestões que chegam do app da loja. Os não lidos ficam no topo." />

      <nav aria-label="Filtrar por status" className="flex flex-wrap gap-2">
        {abas.map((a) => {
          const ativo = a.valor === status;
          return (
            <Link key={a.rotulo} href={href({ status: a.valor })} aria-current={ativo ? "page" : undefined} className={`inline-flex h-10 items-center gap-2 rounded-full border-2 px-4 text-[15px] font-semibold transition ${ativo ? "border-espresso bg-espresso text-marfim" : "border-borda bg-white hover:bg-marfim"}`}>
              {a.rotulo}
              <span className={`text-[13px] ${ativo ? "text-marfim/80" : "text-suave"}`}>{a.n}</span>
            </Link>
          );
        })}
      </nav>

      <form className="flex flex-wrap gap-2" action="/chamados">
        {status && <input type="hidden" name="status" value={status} />}
        <input name="q" defaultValue={q} placeholder="Buscar por código, loja, pessoa ou assunto" aria-label="Buscar chamados" className="campo max-w-sm" />
        <button className="btn">Buscar</button>
        {q && <Link href={status ? `/chamados?status=${status}` : "/chamados"} className="btn-sec">Limpar</Link>}
      </form>

      <div className="cartao overflow-x-auto !rounded-3xl !px-6 !py-2">
        <table className="tabela">
          <thead>
            <tr>
              <th>Chamado</th>
              <th>Loja e pessoa</th>
              <th>Assunto</th>
              <th>Status</th>
              <th>Atividade</th>
            </tr>
          </thead>
          <tbody>
            {itens.length === 0 && (
              <tr>
                <td colSpan={5}>
                  <VazioExplicado titulo={q || status ? "Nenhum chamado com esse filtro" : "Ainda não chegou nenhum chamado"}>
                    {q || status ? "Tente outra busca ou volte para Todos." : "Eles aparecem aqui quando alguém usa o Falar com o suporte no app da loja."}
                  </VazioExplicado>
                </td>
              </tr>
            )}
            {itens.map((t) => {
              const naoLido = t.lidoPelaEquipeEm === null;
              const info = infoStatus(t.status);
              return (
                <tr key={t.id} className={`align-top ${naoLido ? "bg-mel-claro/40" : ""}`}>
                  <td className="whitespace-nowrap">
                    <Link href={`/chamados/${t.id}`} className="flex items-center gap-2 font-semibold underline-offset-2 hover:underline">
                      {naoLido && <span aria-label="Não lido" className="h-2.5 w-2.5 flex-none rounded-full bg-terracota-escuro" />}
                      {codigoDoChamado(t.numero)}
                    </Link>
                    <span className="text-[13px] text-suave">{ROTULO_TIPO_CHAMADO[t.tipo]}</span>
                  </td>
                  <td>
                    <p className="font-semibold">{t.nomeLoja}</p>
                    <p className="text-[13px] text-suave">{t.nomeAutor}</p>
                  </td>
                  <td className="max-w-[360px]">
                    <Link href={`/chamados/${t.id}`} className={`line-clamp-2 hover:underline ${naoLido ? "font-bold" : ""}`}>{tituloDoChamado(t.assunto, t.mensagens[0]?.texto ?? "")}</Link>
                    <span className="text-[13px] text-suave">{t._count.mensagens} {t._count.mensagens === 1 ? "mensagem" : "mensagens"}</span>
                  </td>
                  <td><Pill tom={info.tom}>{info.rotulo}</Pill></td>
                  <td className="whitespace-nowrap text-suave">{quando(t.atualizadoEm, agora)}</td>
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
            {pagina > 1 && <Link href={href({ pagina: pagina - 1 })} className="btn-sec">Anterior</Link>}
            {pagina < paginas && <Link href={href({ pagina: pagina + 1 })} className="btn-sec">Próxima</Link>}
          </div>
        </div>
      )}
    </>
  );
}
