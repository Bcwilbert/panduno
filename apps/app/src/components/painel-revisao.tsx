"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import type { Estado } from "@/lib/acao";
import { IconeAlerta, IconeCamera, IconeCheck, IconeInterrogacao, IconeSetaDireita, IconeX } from "@/components/icones";

export type FotoRev = { id: string; url: string; exemplo: boolean; parecer: "PASSED" | "FAILED" | "INCONCLUSIVE" | null; legenda: string };
export type ItemRev = {
  id: string; nome: string; equipamento: string | null; critico: boolean; valor: string; limite: string | null; falha: boolean; foraMotivo: string | null;
  observacao: string | null; autor: string; primeiroNomeAutor: string; fotos: FotoRev[]; acao: { id: string; texto: string } | null;
  resultado: "PASSED" | "FAILED" | "INCONCLUSIVE" | "MISSING"; resultadoOriginal: string | null; pedidoAberto: string | null; podeDecidir: boolean;
};
export type Acoes = {
  parecer: (e: string, d: "PASSED" | "FAILED" | "INCONCLUSIVE", motivo?: string) => Promise<Estado>;
  novaFoto: (i: string, t: string) => Promise<Estado>;
  decidir: (i: string, d: "PASSED" | "FAILED" | "INCONCLUSIVE", m: string) => Promise<Estado>;
  concluir: (e: string) => Promise<Estado>;
};

const DECISOES = [
  { v: "PASSED" as const, r: "Aprovar", i: <IconeCheck tamanho={20} traco={2.6} /> },
  { v: "FAILED" as const, r: "Reprovar", i: <IconeX tamanho={18} /> },
  { v: "INCONCLUSIVE" as const, r: "Inconclusiva", i: <IconeInterrogacao tamanho={18} /> },
];

function Foto({ f }: { f: FotoRev }) {
  return (
    <figure className="flex flex-col gap-1.5">
      <div className="relative overflow-hidden rounded-2xl bg-borda">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={f.url} alt={f.legenda} className="aspect-[4/3] w-full object-cover" />
        {f.exemplo && <span className="absolute bottom-3 left-3 rounded-full bg-espresso px-3 py-1 text-[12px] font-bold text-marfim">Foto de exemplo</span>}
      </div>
      <figcaption className="text-[14px] text-suave">{f.legenda}</figcaption>
    </figure>
  );
}

function CartaoFoto({ item, acoes, executionId }: { item: ItemRev; acoes: Acoes; executionId: string }) {
  const foto = item.fotos[0];
  const decidida = foto.parecer === "PASSED" || foto.parecer === "FAILED";
  const [aberto, setAberto] = useState(!decidida);
  const [escolha, setEscolha] = useState<"PASSED" | "FAILED" | "INCONCLUSIVE" | null>(foto.parecer === "INCONCLUSIVE" ? "INCONCLUSIVE" : null);
  const [texto, setTexto] = useState("");
  const [msg, setMsg] = useState("");
  const [pendente, iniciar] = useTransition();
  const rodar = (fn: () => Promise<Estado>) => iniciar(async () => { setMsg(""); const r = await fn(); if (r.erro) setMsg(r.erro); else if (r.aviso) setMsg(r.aviso); });
  void executionId;

  if (!aberto && decidida) {
    return (
      <div className="flex items-center gap-3.5 border-t-2 border-linha py-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={foto.url} alt="Foto" className="h-[60px] w-[108px] flex-none rounded-xl object-cover" />
        <div className="flex min-w-0 flex-1 flex-col"><span className="text-[13px] text-suave">{item.equipamento ?? item.nome}{item.critico ? " · crítico" : ""}</span><span className="text-[16px] font-bold">{item.valor}{item.limite ? <span className="font-normal text-suave"> · limite {item.limite}</span> : null}</span></div>
        <span className={`pill !px-3 !py-1 !text-[13px] ${foto.parecer === "PASSED" ? "bg-salvia-borda text-salvia-texto" : "pill-vermelho"}`}>{foto.parecer === "PASSED" ? <><IconeCheck tamanho={14} />Foto aprovada</> : "Foto reprovada"}</span>
        <button type="button" className="link-texto text-[15px]" onClick={() => setAberto(true)} aria-label={`Mudar a decisão da foto de ${item.nome}`}>Mudar</button>
      </div>
    );
  }
  return (
    <article className={`flex flex-col gap-4 rounded-3xl border-2 bg-white p-4 lg:grid lg:grid-cols-[minmax(0,320px)_1fr] lg:gap-6 lg:border-0 lg:border-t-2 lg:border-linha lg:rounded-none lg:px-0 ${item.falha && item.critico ? "border-alerta-borda" : "border-borda"}`} aria-label={`Revisar ${item.nome}`}>
      <div className="flex flex-col gap-3">
        <Foto f={foto} />
        {item.observacao && <p className="text-[15px]"><strong>{item.primeiroNomeAutor} escreveu:</strong> {item.observacao}</p>}
        {item.fotos.length > 1 && <div className="grid grid-cols-2 gap-2">{item.fotos.slice(1).map((f) => <Foto key={f.id} f={f} />)}</div>}
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {item.equipamento && <span className="pill pill-mel !py-1">{item.equipamento}</span>}
          {item.falha && item.critico && <span className="rounded-full bg-alerta px-3 py-1 text-[13px] font-bold text-white">Falha crítica</span>}
          {item.falha && !item.critico && <span className="pill pill-vermelho !py-1">Fora do esperado</span>}
        </div>
        <p className="flex flex-wrap items-baseline gap-x-3"><span className={`font-titulo font-semibold leading-none ${/^\d+ fotos?$/.test(item.valor) ? "text-[30px]" : "text-[40px]"} ${item.falha ? "text-alerta" : ""}`}>{/^\d+ fotos?$/.test(item.valor) ? item.nome : item.valor}</span>{item.limite && <span className="text-[16px] text-suave">O limite é {item.limite}</span>}</p>
        {item.acao && <Link href={`/planos?p=${item.acao.id}`} className="flex items-center justify-between rounded-xl bg-alerta-claro px-4 py-3 text-[16px] font-bold text-alerta">{item.acao.texto}<IconeSetaDireita /></Link>}
        {item.pedidoAberto && <p className="rounded-xl bg-mel-claro p-3 text-[15px] text-mel-escuro"><strong>Nova foto pedida:</strong> {item.pedidoAberto}. Aguardando {item.primeiroNomeAutor}.</p>}
        {item.podeDecidir && (
          <>
            <h3 className="font-sans text-[17px] font-bold">A foto prova a resposta?</h3>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Decisão sobre a foto">
              {DECISOES.map((d) => {
                const on = (escolha ?? foto.parecer) === d.v;
                return (
                  <button key={d.v} type="button" aria-pressed={on} disabled={pendente} onClick={() => { setEscolha(d.v); setMsg(""); if (d.v === "PASSED") rodar(() => acoes.parecer(foto.id, "PASSED")); }} className={`flex min-h-[64px] flex-col items-center justify-center gap-0.5 rounded-2xl border-[3px] px-1 text-[14px] font-bold lg:min-h-14 lg:flex-row lg:gap-1.5 ${on ? "border-espresso bg-espresso text-marfim" : "border-campo bg-white"}`}>{d.i}{d.r}</button>
                );
              })}
            </div>
            {escolha === "FAILED" && (
              <div className="flex flex-col gap-2 rounded-2xl bg-alerta-claro p-3.5">
                <label htmlFor={`rep-${item.id}`} className="rotulo">Por que a foto não prova a resposta?</label>
                <input id={`rep-${item.id}`} value={texto} onChange={(e) => setTexto(e.target.value)} className="campo" placeholder="Ex.: a leitura não bate com o valor informado" />
                <button type="button" className="btn-cta w-full" disabled={pendente} onClick={() => rodar(() => acoes.parecer(foto.id, "FAILED", texto))}>Reprovar a foto</button>
              </div>
            )}
            {escolha === "INCONCLUSIVE" && (
              <div className="flex flex-col gap-3 rounded-2xl bg-mel-claro p-3.5">
                <p className="text-[16px]"><strong>Não dá para concluir com esta foto.</strong> Peça outra. A primeira continua guardada no histórico.</p>
                <label htmlFor={`nf-${item.id}`} className="text-[16px] font-bold">O que precisa aparecer na nova foto?</label>
                <input id={`nf-${item.id}`} value={texto} onChange={(e) => setTexto(e.target.value)} className="campo" placeholder="Mostre o visor de frente, sem reflexo." />
                <button type="button" className="btn-cta w-full" disabled={pendente} onClick={() => rodar(() => acoes.novaFoto(item.id, texto))}><IconeCamera />Pedir nova foto ao {item.primeiroNomeAutor}</button>
                <button type="button" className="link-texto self-start text-[14px]" disabled={pendente} onClick={() => rodar(() => acoes.parecer(foto.id, "INCONCLUSIVE"))}>Só marcar como inconclusiva</button>
              </div>
            )}
            {msg && <p role="alert" className="text-sm font-semibold text-alerta">{msg}</p>}
            <Decisao item={item} acoes={acoes} />
          </>
        )}
      </div>
    </article>
  );
}

// "Decidir diferente do automático": exige justificativa, e o resultado original fica registrado ao lado.
function Decisao({ item, acoes }: { item: ItemRev; acoes: Acoes }) {
  const [aberto, setAberto] = useState(false);
  const [d, setD] = useState<"PASSED" | "FAILED" | "INCONCLUSIVE">("PASSED");
  const [m, setM] = useState("");
  const [msg, setMsg] = useState("");
  const [pendente, iniciar] = useTransition();
  if (!aberto) return <button type="button" className="link-texto self-start text-[14px]" onClick={() => setAberto(true)}>Decidir o resultado do item de outro jeito</button>;
  return (
    <div className="flex flex-col gap-2 rounded-2xl border-2 border-borda p-3.5">
      <p className="text-[14px] text-suave">O resultado pelas regras é <strong>{rotuloVeredito(item.resultadoOriginal ?? item.resultado)}</strong>. Ele continua guardado.</p>
      <label htmlFor={`dec-${item.id}`} className="rotulo">Novo resultado do item</label>
      <select id={`dec-${item.id}`} value={d} onChange={(e) => setD(e.target.value as typeof d)} className="campo !h-12">
        <option value="PASSED">Aprovado</option><option value="FAILED">Reprovado</option><option value="INCONCLUSIVE">Inconclusivo</option>
      </select>
      <label htmlFor={`just-${item.id}`} className="rotulo">Justificativa</label>
      <input id={`just-${item.id}`} value={m} onChange={(e) => setM(e.target.value)} className="campo !h-12" placeholder="Explique a decisão, com pelo menos 10 letras" />
      {msg && <p role="alert" className="text-sm font-semibold text-alerta">{msg}</p>}
      <button type="button" className="btn-sec" disabled={pendente} onClick={() => iniciar(async () => { const r = await acoes.decidir(item.id, d, m); setMsg(r.erro ?? ""); })}>Registrar decisão</button>
    </div>
  );
}

export const rotuloVeredito = (v: string) => (v === "PASSED" ? "aprovado" : v === "FAILED" ? "reprovado" : v === "INCONCLUSIVE" ? "inconclusivo" : "sem resposta");

export function PainelRevisao({ executionId, itens, acoes, podeFechar, planoLink }: { executionId: string; itens: ItemRev[]; acoes: Acoes; podeFechar: boolean; planoLink: string | null }) {
  const comFoto = itens.filter((i) => i.fotos.length > 0);
  const semFoto = itens.filter((i) => i.fotos.length === 0);
  const [msg, setMsg] = useState("");
  const [pendente, iniciar] = useTransition();
  return (
    <div className="flex flex-col gap-1">
      {comFoto.map((i) => <CartaoFoto key={i.id} item={i} acoes={acoes} executionId={executionId} />)}
      {comFoto.length === 0 && <p className="border-t-2 border-linha py-4 text-[15px] text-suave">Nenhuma foto nesta rotina. As respostas estão abaixo.</p>}
      <section className="border-t-2 border-linha pt-4" aria-label="Outras respostas">
        <h3 className="mb-2 font-sans text-[15px] font-semibold text-suave">Outras respostas (sem foto)</h3>
        <ul className="flex flex-col rounded-3xl border-2 border-borda bg-white px-4 lg:grid lg:grid-cols-5 lg:gap-3 lg:rounded-none lg:border-0 lg:bg-transparent lg:px-0">
          {semFoto.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 border-b-2 border-linha py-3.5 last:border-b-0 lg:flex-col lg:items-start lg:gap-0.5 lg:rounded-2xl lg:border-0 lg:bg-white lg:px-3.5 lg:py-3">
              <span className="text-[15px] text-suave">{i.equipamento ?? i.nome}</span>
              <span className={`font-bold ${i.falha ? "text-alerta" : i.valor === "Nenhuma" ? "font-normal text-suave" : ""}`}>{i.valor}{i.falha && <IconeAlerta tamanho={14} className="ml-1 inline" />}</span>
            </li>
          ))}
          {semFoto.length === 0 && <li className="py-3.5 text-[15px] text-suave">Todas as respostas têm foto.</li>}
        </ul>
      </section>
      {podeFechar && (
        <div className="flex flex-col gap-2 pt-4">
          {msg && <p role="status" className="text-sm font-semibold text-salvia-escuro">{msg}</p>}
          <div className="flex flex-col gap-2 lg:flex-row">
            <button type="button" className="btn-sec" disabled={pendente} onClick={() => iniciar(async () => { const r = await acoes.concluir(executionId); setMsg(r.erro ?? r.aviso ?? ""); })}>Salvar revisão</button>
            {planoLink && <Link href={planoLink} className="btn-sec">Salvar e ver o plano de ação</Link>}
          </div>
        </div>
      )}
    </div>
  );
}
