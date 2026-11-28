import Link from "next/link";
import { exigirAcaoNaPagina } from "@/lib/loja";
import { carregarExecucoes, type ExecucaoView } from "@/lib/loja/execucoes";
import { nomesDe } from "@/lib/loja/escopo";
import { armazenamento } from "@/lib/storage";
import { pode } from "@/lib/permissoes";
import { enviadaComAtraso } from "@/lib/checklists/execucao";
import { limiteLegivel, valorLegivel } from "@/lib/checklists/formato";
import { diaRelativo, horaLocal } from "@/lib/checklists/tempo";
import { IconeAlerta, IconeRelogio, IconeSetaDireita } from "@/components/icones";
import { PainelRevisao, type ItemRev } from "@/components/painel-revisao";
import { concluir, decidir, novaFoto, parecer } from "./actions";

export const metadata = { title: "Revisão" };
export const dynamic = "force-dynamic";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export default async function RevisaoPage({ searchParams }: { searchParams: Promise<{ e?: string; aba?: string }> }) {
  const ctx = await exigirAcaoNaPagina("revisao.ver", "CHECKLISTS");
  const { e: sel, aba } = await searchParams;
  const revisados = aba === "revisados";
  const execs = await carregarExecucoes(ctx, { estado: revisados ? "ENCERRADA" : "EM_REVISAO", enviadoEm: { not: null } });
  const todos = await carregarExecucoes(ctx, { estado: "EM_REVISAO" });
  const lista = execs.sort((a, b) => (revisados ? (b.enviadoEm?.getTime() ?? 0) - (a.enviadoEm?.getTime() ?? 0) : Number(b.resumo.pendenciasCriticas > 0) - Number(a.resumo.pendenciasCriticas > 0) || (a.enviadoEm?.getTime() ?? 0) - (b.enviadoEm?.getTime() ?? 0)));
  const nomes = await nomesDe(ctx, lista.flatMap((x) => [x.enviadoPor, ...x.itens.flatMap((i) => [i.respondidoPor, ...i.fotos.map((f) => f.enviadoPor)])]));
  const agora = new Date();
  const selecionada = lista.find((x) => x.id === sel) ?? (sel ? undefined : lista[0]);
  const fotosPara = (x: ExecucaoView) => x.itens.flatMap((i) => i.fotosAtivas).filter((f) => f.parecer === null || f.parecer === "INCONCLUSIVE").length;

  const card = (x: ExecucaoView) => {
    const falhas = x.itens.filter((i) => i.critico && i.avaliacao.veredito === "FAILED").length;
    const atraso = enviadaComAtraso(x.enviadoEm, x.prazoEm);
    const n = fotosPara(x);
    const ativo = selecionada?.id === x.id;
    return (
      <Link key={x.id} href={`/revisao?e=${x.id}${revisados ? "&aba=revisados" : ""}`} aria-current={ativo ? "true" : undefined} className={`flex flex-col gap-2.5 rounded-3xl border-2 bg-white p-4 ${ativo ? "lg:border-[3px] lg:border-espresso" : falhas > 0 ? "border-alerta-borda" : "border-borda"}`}>
        <div className="flex flex-wrap gap-2">
          {falhas > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-alerta px-3 py-1 text-[13px] font-bold text-white"><IconeAlerta tamanho={14} />{plural(falhas, "falha crítica", "falhas críticas")}</span>}
          {atraso && <span className="pill pill-mel !py-1"><IconeRelogio />Enviada com atraso</span>}
        </div>
        <span className="font-titulo text-[24px] font-semibold leading-tight">{x.nomeModelo}</span>
        <span className="text-[15px]">{x.setor} · {nomes.get(x.enviadoPor ?? "") ?? "Equipe"}</span>
        <span className="border-b-2 border-linha pb-2.5 text-[14px] text-suave">Enviada {x.enviadoEm ? `${diaRelativo(x.enviadoEm, agora, x.fuso)} às ${horaLocal(x.enviadoEm, x.fuso)}` : ""} · {atraso ? `o prazo era ${horaLocal(x.prazoEm, x.fuso)}` : "dentro do prazo"}</span>
        <span className="flex items-center justify-between"><span className="text-[14px] text-suave">{revisados ? "Revisão encerrada" : n > 0 ? plural(n, "foto para conferir", "fotos para conferir") : "Sem fotos pendentes"}</span><span className="flex items-center gap-1 font-bold lg:hidden">{revisados ? "Ver" : "Revisar"}<IconeSetaDireita /></span></span>
      </Link>
    );
  };

  let detalhe: React.ReactNode = null;
  if (selecionada) {
    const x = selecionada;
    const podeDecidir = pode(ctx.ator, "revisao.conferir", { setorId: x.sectorId });
    const itens: ItemRev[] = await Promise.all(
      x.itens.filter((i) => i.aplicavel).map(async (i) => {
        const autor = nomes.get(i.fotos[0]?.enviadoPor ?? i.respondidoPor ?? "") ?? "a pessoa";
        const planoTxt = i.acao ? "Plano de ação aberto" : null;
        const a = i.acao ? await ctx.db.action.findUnique({ where: { id: i.acao.id }, select: { createdAt: true } }) : null;
        return {
          id: i.id,
          nome: i.nome,
          equipamento: i.equipamentoNome,
          critico: i.critico,
          valor: valorLegivel(i, i.resposta, i.fotosAtivas.length),
          limite: limiteLegivel(i),
          falha: i.avaliacao.veredito === "FAILED",
          foraMotivo: i.avaliacao.motivo,
          observacao: i.observacao,
          autor,
          primeiroNomeAutor: autor.split(" ")[0],
          fotos: await Promise.all(i.fotosAtivas.map(async (f, n) => ({ id: f.id, url: await armazenamento().urlAssinada(ctx.tenantId, f.chave, 300), exemplo: f.exemplo, parecer: f.parecer, legenda: `Foto ${n + 1} · tirada às ${horaLocal(f.enviadoEm, x.fuso)} por ${nomes.get(f.enviadoPor) ?? "a pessoa"}` }))),
          acao: i.acao && planoTxt ? { id: i.acao.id, texto: `${planoTxt} às ${a ? horaLocal(a.createdAt, x.fuso) : ""}` } : null,
          resultado: i.avaliacao.veredito,
          resultadoOriginal: i.decisaoHumana?.vereditoOriginal ?? null,
          pedidoAberto: i.pedidoAberto?.instrucao ?? null,
          podeDecidir: podeDecidir && !revisados,
        };
      }),
    );
    const planoDoCritico = x.itens.find((i) => i.acao && i.critico)?.acao?.id;
    const atraso = enviadaComAtraso(x.enviadoEm, x.prazoEm);
    detalhe = (
      <section className="flex min-w-0 flex-col gap-4 lg:rounded-[28px] lg:border-2 lg:border-borda lg:bg-white lg:p-6" aria-label={`Revisão de ${x.nomeModelo}`}>
        <Link href={`/revisao${revisados ? "?aba=revisados" : ""}`} className="link-texto -mb-2 self-start text-[15px] no-underline lg:hidden">← Voltar para a fila</Link>
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3 lg:justify-between">
            <h2 className="text-[28px] leading-tight">{x.nomeModelo}</h2>
            {planoDoCritico && !revisados && <Link href={`/planos?p=${planoDoCritico}`} className="btn-sec hidden lg:inline-flex">Salvar e ver o plano de ação</Link>}
          </div>
          <p className="text-[15px] text-suave">{nomes.get(x.enviadoPor ?? "") ?? "Equipe"} · enviada {x.enviadoEm ? `${diaRelativo(x.enviadoEm, agora, x.fuso)} às ${horaLocal(x.enviadoEm, x.fuso)}` : ""}, {atraso ? "com atraso" : "dentro do prazo"} · modelo versão {x.versaoModelo}</p>
          <p className="mt-2 text-[14px]">
            <strong>{x.resumo.respondidos}/{x.resumo.obrigatorios}</strong> respondidos · <strong>{x.resumo.aprovados}/{x.resumo.obrigatorios}</strong> aprovados · {x.resumo.aprovacaoBps === null ? "N/A" : `${Math.round(x.resumo.aprovacaoBps / 100)}%`} de aprovação · {plural(x.resumo.inconclusivos, "inconclusivo", "inconclusivos")} · {plural(x.resumo.pendenciasCriticas, "pendência crítica", "pendências críticas")}
          </p>
          <p className="text-[14px] text-suave">{x.estado === "ENCERRADA" ? "Revisão encerrada." : "Revisão aberta: ela só encerra quando tudo tem resposta, nada está inconclusivo e cada falha tem plano de ação."}</p>
        </div>
        <PainelRevisao executionId={x.id} itens={itens} acoes={{ parecer, novaFoto, decidir, concluir }} podeFechar={podeDecidir && !revisados} planoLink={planoDoCritico ? `/planos?p=${planoDoCritico}` : null} />
      </section>
    );
  }

  return (
    <>
      <div className={`flex-col gap-4 lg:flex lg:flex-row lg:items-start lg:justify-between lg:gap-6 ${sel ? "hidden" : "flex"}`}>
        <div className="flex flex-col gap-0.5">
          <h1 className="titulo-pagina">Revisão</h1>
          <p className="text-suave">Confira as respostas e as fotos de cada checklist enviado.</p>
        </div>
        <nav aria-label="Fila de revisão" className="grid grid-cols-2 gap-1 rounded-2xl bg-linha p-1 lg:w-[300px]">
          <Link href="/revisao" aria-current={!revisados ? "page" : undefined} className={`flex min-h-12 items-center justify-center rounded-xl text-[16px] font-bold ${!revisados ? "bg-white shadow-sm" : "text-menu"}`}>Para revisar · {todos.length}</Link>
          <Link href="/revisao?aba=revisados" aria-current={revisados ? "page" : undefined} className={`flex min-h-12 items-center justify-center rounded-xl text-[16px] font-bold ${revisados ? "bg-white shadow-sm" : "text-menu"}`}>Revisados</Link>
        </nav>
      </div>
      {lista.length === 0 ? (
        <p className="cartao text-[15px]">{revisados ? "Nenhuma revisão encerrada nos últimos dias." : "Nada para revisar agora. Quando alguém enviar um checklist com foto ou falha, ele aparece aqui."}</p>
      ) : (
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start lg:gap-5">
          <div className={`flex flex-col gap-3 ${sel ? "hidden lg:flex" : ""}`}>
            {lista.map(card)}
            {!revisados && <p className="text-[14px] text-suave">Checklist sem foto e sem falha não precisa de revisão. Ele entra direto em Revisados.</p>}
          </div>
          <div className={sel ? "" : "hidden lg:block"}>{detalhe}</div>
        </div>
      )}
    </>
  );
}
