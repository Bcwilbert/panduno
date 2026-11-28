import Link from "next/link";
import type { Hoje, IndicadoresDaLoja, PrecisaDeVoce, Rotina, Turno } from "@/lib/loja/hoje";
import { ROTULO_TURNO } from "@/lib/loja/hoje";
import { porcentagem } from "@/lib/checklists/resumo";
import { diaPorExtenso, horaLocal, restante } from "@/lib/checklists/tempo";
import { IconeAlerta, IconeRelogio, IconeRevisao, IconeSeta, IconeSetaDireita } from "@/components/icones";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export type Filtro = "todas" | "atrasadas" | "execucao" | "enviadas" | "pendentes";
export const FILTROS: { v: Filtro; r: string; vale: (r: Rotina) => boolean }[] = [
  { v: "todas", r: "Todas", vale: () => true },
  { v: "atrasadas", r: "Atrasadas", vale: (r) => r.situacao === "ATRASADA" },
  { v: "execucao", r: "Em execução", vale: (r) => r.situacao === "EM_EXECUCAO" },
  { v: "enviadas", r: "Enviadas", vale: (r) => r.situacao === "ENVIADA" || r.situacao === "ENVIADA_COM_ATRASO" },
  { v: "pendentes", r: "Pendentes", vale: (r) => r.situacao === "PENDENTE" || r.situacao === "PREVISTA" },
];

export function Situacao({ r }: { r: Rotina }) {
  const h = (d: Date) => horaLocal(d, r.fuso);
  switch (r.situacao) {
    case "ENVIADA":
      return <span className="pill !px-3 !py-1 !text-[14px] bg-salvia-borda text-salvia-texto">Enviada {r.enviadoEm ? h(r.enviadoEm) : ""}</span>;
    case "ENVIADA_COM_ATRASO":
      return <span className="pill pill-mel !px-3 !py-1 !text-[14px]">Enviada com atraso</span>;
    case "ATRASADA":
      return <span className="pill pill-vermelho !px-3 !py-1 !text-[14px]"><IconeAlerta tamanho={14} />Atrasada</span>;
    case "EM_EXECUCAO":
      return <span className="pill pill-rosa !px-3 !py-1 !text-[14px]">Em execução</span>;
    case "PENDENTE":
      return <span className="pill pill-mel !px-3 !py-1 !text-[14px]">Pendente</span>;
    case "PREVISTA":
      return <span className="pill pill-bege !px-3 !py-1 !text-[14px]">Abre {h(r.previstoEm)}</span>;
    default:
      return <span className="pill pill-bege !px-3 !py-1 !text-[14px]">Dispensada</span>;
  }
}

function Chips({ rotinas, atual, base }: { rotinas: Rotina[]; atual: Filtro; base: string }) {
  return (
    <nav aria-label="Filtrar rotinas" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 lg:mx-0 lg:flex-wrap lg:px-0">
      {FILTROS.map((f) => {
        const n = rotinas.filter(f.vale).length;
        const on = f.v === atual;
        return (
          <Link key={f.v} href={f.v === "todas" ? base : `${base}?f=${f.v}`} aria-current={on ? "true" : undefined} className={`inline-flex h-11 flex-none items-center rounded-full border-2 px-[18px] text-[15px] font-bold ${on ? "border-espresso bg-espresso text-marfim" : "border-tracejado bg-white"}`}>
            {f.r} · {n}
          </Link>
        );
      })}
    </nav>
  );
}

const href = (r: Rotina, gestor: boolean) => (r.aberta ? (gestor && ["ENVIADA", "ENVIADA_COM_ATRASO"].includes(r.situacao) ? `/revisao?e=${r.id}` : `/executar/${r.id}`) : null);

// ---- operador (ref 01) ----
export function HojeOperador({ hoje, filtro }: { hoje: Hoje; filtro: Filtro }) {
  const { rotinas, proxima, agora } = hoje;
  const f = FILTROS.find((x) => x.v === filtro) ?? FILTROS[0];
  const lista = rotinas.filter(f.vale);
  const turnos = (["manha", "tarde", "noite"] as Turno[]).filter((t) => lista.some((r) => r.turno === t));
  const aFazer = rotinas.filter((r) => ["PENDENTE", "EM_EXECUCAO", "ATRASADA", "PREVISTA"].includes(r.situacao));
  const falta = proxima ? restante(proxima.prazoEm, agora) : null;
  return (
    <>
      {hoje.pedidosDeFoto.map((p) => (
        <Link key={p.itemId} href={`/executar/${p.execucaoId}`} className="flex items-center gap-3 rounded-3xl border-2 border-mel bg-mel-claro p-4">
          <span className="flex min-w-0 flex-1 flex-col"><span className="text-[13px] font-bold text-mel-escuro">Nova foto pedida pela revisão</span><span className="font-bold">{p.item} · {p.rotina}</span><span className="text-sm">{p.instrucao}</span></span>
          <IconeSetaDireita className="text-mel-escuro" />
        </Link>
      ))}
      {proxima && falta ? (
        <section className="flex flex-col gap-3 rounded-[28px] bg-espresso p-5 text-marfim lg:max-w-2xl" aria-label="Sua próxima tarefa">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[14px] font-semibold text-mel">Sua próxima tarefa</span>
            <span className={`rounded-full px-3 py-1 text-[13px] font-bold ${falta.vencido ? "bg-alerta-fundo text-alerta" : "bg-mel text-espresso"}`}>{falta.vencido ? "Atrasada" : falta.texto}</span>
          </div>
          <div>
            <h2 className="text-[30px] leading-tight text-white">{proxima.nome}</h2>
            <p className="text-[16px] text-marfim/90">{proxima.setor} · {plural(proxima.itens, "item", "itens")} · até {horaLocal(proxima.prazoEm, proxima.fuso)}</p>
          </div>
          <Link href={`/executar/${proxima.id}`} className="inline-flex h-[60px] items-center justify-center gap-2 rounded-2xl bg-marfim text-[18px] font-bold text-espresso">{proxima.situacao === "EM_EXECUCAO" ? "Continuar" : "Começar"}<IconeSeta /></Link>
        </section>
      ) : (
        <section className="rounded-3xl bg-salvia-claro p-5 lg:max-w-2xl">
          <h2 className="text-[21px]">{rotinas.length === 0 ? "Nenhuma tarefa para hoje" : aFazer.length === 0 ? "Tudo feito por enquanto" : "Nada para começar agora"}</h2>
          <p className="mt-1 text-[15px]">
            {rotinas.length === 0 ? "Não há agenda aberta para o seu setor hoje. Quando o gerente publicar uma agenda, a tarefa aparece aqui." : aFazer.length === 0 ? "Você enviou tudo o que estava aberto. A próxima rotina aparece aqui quando abrir." : `A próxima rotina abre às ${horaLocal(aFazer[0].previstoEm, aFazer[0].fuso)}.`}
          </p>
        </section>
      )}
      <Chips rotinas={rotinas} atual={filtro} base="/checklists" />
      <div className="flex flex-col gap-4 lg:max-w-2xl">
        {turnos.map((t) => (
          <section key={t} className="flex flex-col gap-2.5">
            <h2 className="font-sans text-[14px] font-semibold text-suave">{ROTULO_TURNO[t]} · {[...new Set(lista.filter((r) => r.turno === t).map((r) => r.setor))].join(", ")}</h2>
            {lista.filter((r) => r.turno === t).map((r) => {
              const h = href(r, false);
              const corpo = (
                <>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-[18px] font-bold leading-tight">{r.nome}</span>
                    <span className="text-[15px] text-suave">{plural(r.itens, "item", "itens")} · {r.situacao === "PREVISTA" ? `das ${horaLocal(r.previstoEm, r.fuso)} às ${horaLocal(r.prazoEm, r.fuso)}${r.viraNoite ? ` de ${diaSeguinte(r)}` : ""}` : `até ${horaLocal(r.prazoEm, r.fuso)}`}</span>
                    <span className="mt-1"><Situacao r={r} /></span>
                  </span>
                  {h && <IconeSetaDireita className="text-suave" />}
                </>
              );
              const cls = "flex items-center gap-3 rounded-[20px] border-2 border-borda bg-white p-4";
              return h ? <Link key={r.id} href={h} className={cls}>{corpo}</Link> : <div key={r.id} className={cls}>{corpo}</div>;
            })}
            {t === "noite" && lista.some((r) => r.turno === "noite" && r.viraNoite) && <p className="text-sm text-suave">Este turno vira a noite. Ele continua valendo como {diaCurto(hoje)} até {horaLocal(lista.find((r) => r.turno === "noite" && r.viraNoite)!.prazoEm, hoje.fuso)}.</p>}
          </section>
        ))}
        {lista.length === 0 && rotinas.length > 0 && <p className="text-suave">Nenhuma rotina neste filtro.</p>}
      </div>
    </>
  );
}

const diaSeguinte = (r: Rotina) => new Intl.DateTimeFormat("pt-BR", { timeZone: r.fuso, weekday: "long" }).format(r.prazoEm);
const diaCurto = (h: Hoje) => new Intl.DateTimeFormat("pt-BR", { timeZone: h.fuso, weekday: "long" }).format(h.agora);

// ---- gerente (refs 07 e 13) ----
function Indicadores({ i }: { i: IndicadoresDaLoja }) {
  const t = "flex flex-col gap-1 rounded-3xl p-4 lg:px-[18px] lg:py-[18px]";
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      <div className={`${t} bg-salvia-claro`}><span className="text-[15px]">Respondidos</span><span className="font-titulo text-[32px] font-semibold leading-none">{i.respondidos} de {i.obrigatorios}</span></div>
      <div className={`${t} bg-salvia-fundo`}><span className="text-[15px]">Aprovação</span><span className="font-titulo text-[32px] font-semibold leading-none">{porcentagem(i.aprovacaoBps)}</span></div>
      <div className={`${t} bg-mel-claro`}><span className="text-[15px]">No prazo</span><span className="font-titulo text-[32px] font-semibold leading-none">{i.noPrazo} de {i.vencidas}</span></div>
      <div className={`${t} bg-alerta-claro`}><span className="text-[15px] text-alerta">Pendências críticas</span><span className="font-titulo text-[32px] font-semibold leading-none text-alerta">{i.pendenciasCriticas === 0 ? "Nenhuma" : `${i.pendenciasCriticas} ${i.pendenciasCriticas === 1 ? "aberta" : "abertas"}`}</span></div>
    </div>
  );
}

function Precisa({ p }: { p: PrecisaDeVoce }) {
  const linha = "flex items-center gap-3 border-b-2 border-linha py-3 last:border-b-0";
  const vazio = p.criticas.length === 0 && p.paraRevisar.total === 0 && p.atrasadas.length === 0;
  return (
    <section className="flex flex-col gap-3" aria-label="Precisa de você">
      <h2 className="text-[21px]">Precisa de você</h2>
      <div className="rounded-3xl border-2 border-borda bg-white px-4">
        {vazio && <p className="py-4 text-[15px] text-suave">Nada esperando por você agora.</p>}
        {p.criticas.length > 0 && (
          <Link href={`/planos?p=${p.criticas[0].id}`} className={linha}>
            <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-alerta text-white"><IconeAlerta /></span>
            <span className="flex min-w-0 flex-1 flex-col"><span className="font-bold text-alerta">{plural(p.criticas.length, "pendência crítica", "pendências críticas")}</span><span className="text-[14px] text-suave">{p.criticas[0].titulo} · {p.criticas[0].detalhe}</span></span>
            <IconeSetaDireita className="text-suave" />
          </Link>
        )}
        {p.paraRevisar.total > 0 && (
          <Link href="/revisao" className={linha}>
            <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-rosa text-rosa-texto"><IconeRevisao /></span>
            <span className="flex min-w-0 flex-1 flex-col"><span className="font-bold">{plural(p.paraRevisar.total, "checklist para revisar", "checklists para revisar")}</span><span className="text-[14px] text-suave">{p.paraRevisar.nomes.slice(0, 2).join(" e ")}</span></span>
            <IconeSetaDireita className="text-suave" />
          </Link>
        )}
        {p.atrasadas.length > 0 && (
          <Link href={`/executar/${p.atrasadas[0].id}`} className={linha}>
            <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-rosa text-rosa-texto"><IconeRelogio tamanho={22} traco={2.2} /></span>
            <span className="flex min-w-0 flex-1 flex-col"><span className="font-bold">{plural(p.atrasadas.length, "rotina atrasada", "rotinas atrasadas")}</span><span className="text-[14px] text-suave">{p.atrasadas[0].titulo} · {p.atrasadas[0].detalhe}</span></span>
            <IconeSetaDireita className="text-suave" />
          </Link>
        )}
      </div>
    </section>
  );
}

export function HojeGerente({ hoje, filtro, ind, precisa }: { hoje: Hoje; filtro: Filtro; ind: IndicadoresDaLoja; precisa: PrecisaDeVoce }) {
  const f = FILTROS.find((x) => x.v === filtro) ?? FILTROS[0];
  const lista = hoje.rotinas.filter(f.vale);
  const turnos = (["manha", "tarde", "noite"] as Turno[]).filter((t) => lista.some((r) => r.turno === t));
  const sub = (r: Rotina) => (
    <span className="text-[13px] text-suave">
      {r.setor}
      {r.falhasCriticas > 0 ? <> · <span className="font-semibold text-alerta">{plural(r.falhasCriticas, "falha crítica", "falhas críticas")}</span></> : r.situacao === "EM_EXECUCAO" ? ` · ${r.respondidos} de ${r.itens} itens` : r.viraNoite ? " · vira a noite" : ""}
    </span>
  );
  const prazo = (r: Rotina) => (r.situacao === "ATRASADA" ? `Era até ${horaLocal(r.prazoEm, r.fuso)}` : ["PENDENTE", "EM_EXECUCAO"].includes(r.situacao) ? `Até ${horaLocal(r.prazoEm, r.fuso)}` : r.situacao === "PREVISTA" || r.situacao.startsWith("ENVIADA") ? (r.situacao === "PREVISTA" ? `${horaLocal(r.previstoEm, r.fuso)} às ${horaLocal(r.prazoEm, r.fuso)}` : `Até ${horaLocal(r.prazoEm, r.fuso)}`) : "");
  return (
    <div className="flex flex-col gap-5 lg:gap-6">
      <div className="flex flex-col gap-6 lg:flex-col-reverse">
        <div className="lg:hidden"><Precisa p={precisa} /></div>
        <section className="flex flex-col gap-3" aria-label="Como a loja está indo">
          <div className="flex items-baseline justify-between"><h2 className="text-[21px] max-lg:font-titulo lg:font-sans lg:text-[15px] lg:font-normal lg:text-suave"><span className="lg:hidden">Como a loja está indo</span><span className="hidden lg:inline">Como a loja está indo · últimos 7 dias</span></h2><span className="text-sm text-suave lg:hidden">Últimos 7 dias</span></div>
          <Indicadores i={ind} />
        </section>
      </div>
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-8">
        <section className="flex min-w-0 flex-col gap-3" aria-label="Rotinas de hoje">
          <h2 className="text-[21px] lg:text-[22px]">Rotinas de hoje</h2>
          <Chips rotinas={hoje.rotinas} atual={filtro} base="/checklists" />
          {lista.length === 0 && <p className="cartao text-[15px]">{hoje.rotinas.length === 0 ? "Nenhuma rotina para hoje. Confira a Agenda: sem agenda ativa, nada abre." : "Nenhuma rotina neste filtro."}</p>}
          <div className="hidden overflow-hidden rounded-3xl border-2 border-borda bg-white lg:block">
            {lista.length > 0 && (
              <table className="w-full text-left">
                <thead><tr className="border-b-2 border-linha text-[14px] text-suave"><th className="px-5 py-4 font-semibold">Rotina</th><th className="py-4 font-semibold">Responsável</th><th className="py-4 font-semibold">Prazo</th><th className="py-4 pr-5 font-semibold">Situação</th></tr></thead>
                <tbody>
                  {turnos.flatMap((t) => [
                    <tr key={t} className="border-b-2 border-linha"><th colSpan={4} className="px-5 py-3 text-[14px] font-bold">{ROTULO_TURNO[t].replace("Turno", "Turno")}</th></tr>,
                    ...lista.filter((r) => r.turno === t).map((r) => {
                      const h = href(r, true);
                      return (
                        <tr key={r.id} className="border-b-2 border-linha last:border-b-0">
                          <td className="px-5 py-3.5"><span className="flex flex-col">{h ? <Link href={h} className="text-[16px] font-bold hover:underline">{r.nome}</Link> : <span className="text-[16px] font-bold">{r.nome}</span>}{sub(r)}</span></td>
                          <td className="py-3.5 text-[16px]">{r.responsavelNome?.split(" ")[0] ?? "Equipe"}</td>
                          <td className="py-3.5 text-[16px]">{prazo(r)}</td>
                          <td className="py-3.5 pr-5"><Situacao r={r} /></td>
                        </tr>
                      );
                    }),
                  ])}
                </tbody>
              </table>
            )}
          </div>
          <div className="flex flex-col gap-4 lg:hidden">
            {turnos.map((t) => (
              <section key={t} className="flex flex-col gap-2">
                <h3 className="font-sans text-[14px] font-semibold text-suave">{ROTULO_TURNO[t]}</h3>
                <div className="rounded-3xl border-2 border-borda bg-white px-4">
                  {lista.filter((r) => r.turno === t).map((r) => {
                    const h = href(r, true);
                    const c = (
                      <>
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="text-[14px] text-suave">{r.setor}{r.responsavelNome ? ` · ${r.responsavelNome.split(" ")[0]}` : ""}</span>
                          <span className="text-[17px] font-bold leading-tight">{r.nome}</span>
                          <span className="text-[14px] text-suave">{r.falhasCriticas > 0 ? <span className="font-semibold text-alerta">{plural(r.falhasCriticas, "falha crítica", "falhas críticas")}</span> : r.situacao === "EM_EXECUCAO" ? `Até ${horaLocal(r.prazoEm, r.fuso)} · ${r.respondidos} de ${r.itens} itens` : r.situacao === "PREVISTA" ? `Das ${horaLocal(r.previstoEm, r.fuso)} às ${horaLocal(r.prazoEm, r.fuso)}` : prazo(r)}</span>
                        </span>
                        <Situacao r={r} />
                      </>
                    );
                    const cls = "flex items-center gap-3 border-b-2 border-linha py-3.5 last:border-b-0";
                    return h ? <Link key={r.id} href={h} className={cls}>{c}</Link> : <div key={r.id} className={cls}>{c}</div>;
                  })}
                </div>
              </section>
            ))}
          </div>
        </section>
        <div className="hidden lg:block"><Precisa p={precisa} /></div>
      </div>
    </div>
  );
}

export const cabecalhoHoje = (agora: Date, fuso: string) => `${diaPorExtenso(agora, fuso)} · agora ${horaLocal(agora, fuso)}`;
