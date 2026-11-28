"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Estado } from "@/lib/acao";
import { avaliarItem, validarEntrada, type EntradaBruta } from "@/lib/checklists/avaliar";
import { formatarDecimal } from "@/lib/checklists/decimal";
import type { Resposta } from "@/lib/checklists/tipos";
import { IconeAlerta, IconeCamera, IconeCheck, IconeSeta, IconeX } from "@/components/icones";
import { Simbolo } from "@/components/panda";

export type FotoCliente = { id: string; url: string; exemplo: boolean };
export type ItemCliente = {
  id: string; nome: string; titulo: string; tipo: "SIM_NAO" | "TEXTO" | "ESCOLHA" | "NUMERO" | "CONTAGEM" | "FOTO"; critico: boolean; obrigatorio: boolean;
  unidade: string | null; casas: number; minimo: string | null; maximo: string | null; esperada: boolean | null; opcoes: string[]; opcoesAceitas: string[]; revisaoHumana: boolean;
  fotoMin: number; fotoMax: number; fotoInstrucao: string | null; equipamentoNome: string | null; limite: string | null; versao: number; resposta: Resposta | null; observacao: string | null;
  resumoValor: string; fotos: FotoCliente[]; pedido: { instrucao: string } | null; acao: { id: string } | null;
};
export type SaidaCliente = { enviadoEm: string | null; atraso: boolean; planos: { id: string; titulo: string; marcou: string; limite: string | null; responsavel: string; prazo: string }[]; proxima: { nome: string; quando: string } | null };

type Acoes = {
  assumir: (id: string) => Promise<Estado>;
  salvar: (id: string, itemId: string, entrada: EntradaBruta & { observacao?: string | null }, versao: number) => Promise<Estado>;
  enviar: (id: string, chave: string) => Promise<Estado>;
  apagarFoto: (id: string, itemId: string, fotoId: string) => Promise<Estado>;
};

type Local = { versao: number; booleano: boolean | null; texto: string; escolha: string; numero: string; inteiro: string; observacao: string; fotos: FotoCliente[]; estado: "limpo" | "salvando" | "salvo" | "erro"; erro: string };

const iniciarLocal = (i: ItemCliente): Local => {
  const r = i.resposta?.estado === "RESPONDIDA" ? i.resposta : null;
  return {
    versao: i.versao,
    booleano: r?.booleano ?? null,
    texto: r?.texto ?? "",
    escolha: r?.escolha ?? "",
    numero: r?.numero ? formatarDecimal(r.numero) : "",
    inteiro: r?.inteiro !== null && r?.inteiro !== undefined ? String(r.inteiro) : "",
    observacao: i.observacao ?? "",
    fotos: i.fotos,
    estado: i.resposta ? "salvo" : "limpo",
    erro: "",
  };
};

const regraDe = (i: ItemCliente) => ({ tipo: i.tipo, exigencia: i.critico ? ("CRITICO" as const) : i.obrigatorio ? ("OBRIGATORIO" as const) : ("OPCIONAL" as const), unidade: i.unidade, casas: i.casas, minimo: i.minimo, maximo: i.maximo, esperada: i.esperada, opcoes: i.opcoes, opcoesAceitas: i.opcoesAceitas, revisaoHumana: i.revisaoHumana, fotoMin: i.fotoMin, fotoMax: i.fotoMax });
const entradaDe = (l: Local): EntradaBruta => ({ booleano: l.booleano, texto: l.texto, escolha: l.escolha, numero: l.numero, inteiro: l.inteiro });
const exigeFoto = (i: ItemCliente) => i.fotoMin > 0 || i.tipo === "FOTO";

// Resultado provisório na tela, com as mesmas regras do servidor (o servidor refaz a conta ao enviar).
function avaliarLocal(i: ItemCliente, l: Local) {
  const v = validarEntrada(regraDe(i), entradaDe(l));
  if (!v.ok) return { erro: v.erro, a: null };
  return { erro: null, a: avaliarItem(regraDe(i), v.resposta, l.fotos.map(() => ({ parecer: "PASSED" as const }))) };
}

export function Executar(props: {
  id: string; nome: string; versaoModelo: number | null; setor: string; turno: string; estado: string; prazo: string; falta: string; vencida: boolean; sou: string;
  assumidaPor: string | null; assumidaPorNome: string | null; itens: ItemCliente[]; passoInicial?: number; saida: SaidaCliente; acoes: Acoes;
}) {
  const { itens, acoes, id } = props;
  const enviada = ["ENVIADA", "EM_REVISAO", "ENCERRADA"].includes(props.estado);
  const primeiroPasso = () => {
    if (props.passoInicial !== undefined && props.passoInicial >= 0 && props.passoInicial <= itens.length) return props.passoInicial;
    const faltando = itens.findIndex((i) => !i.resposta && i.obrigatorio);
    return faltando === -1 ? itens.length : faltando;
  };
  // -1 = ainda não começou. Se o servidor já mudou para "em execução" (assumir), a tela entra no primeiro item sem recarregar.
  const [escolhido, setPasso] = useState<number>(() => (props.estado === "EM_EXECUCAO" ? primeiroPasso() : -1));
  const passo = escolhido < 0 && props.estado === "EM_EXECUCAO" ? primeiroPasso() : escolhido;
  const [local, setLocal] = useState<Record<string, Local>>(() => Object.fromEntries(itens.map((i) => [i.id, iniciarLocal(i)])));
  const [erroGeral, setErroGeral] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const chave = useRef("");
  useEffect(() => {
    chave.current = crypto.randomUUID();
  }, []);

  const muda = useCallback((itemId: string, p: Partial<Local>) => setLocal((x) => ({ ...x, [itemId]: { ...x[itemId], ...p } })), []);

  const salvarItem = useCallback(
    async (i: ItemCliente, l: Local, sobre?: Partial<Local>): Promise<boolean> => {
      const atual = { ...l, ...sobre };
      const v = validarEntrada(regraDe(i), entradaDe(atual));
      if (!v.ok) {
        muda(i.id, { ...sobre, estado: "erro", erro: v.erro });
        return false;
      }
      // Foto sem resposta própria (item só de foto): nada para salvar na resposta.
      if (i.tipo === "FOTO") return true;
      muda(i.id, { ...sobre, estado: "salvando", erro: "" });
      try {
        const r = await acoes.salvar(id, i.id, { ...entradaDe(atual), observacao: atual.observacao }, atual.versao);
        if (r.ok) {
          muda(i.id, { versao: r.versao ?? atual.versao, estado: "salvo", erro: "" });
          return true;
        }
        muda(i.id, { estado: "erro", erro: r.erro ?? "Não consegui salvar." });
        if (r.conflito) setErroGeral("Essa resposta mudou em outro aparelho. Confira a versão mais recente");
        return false;
      } catch {
        muda(i.id, { estado: "erro", erro: "Sem conexão. Toque em “Tentar de novo”." });
        return false;
      }
    },
    [acoes, id, muda],
  );

  const assumirE = async () => {
    setOcupado(true);
    setErroGeral("");
    const r = await acoes.assumir(id);
    if (r.erro) {
      setErroGeral(r.erro);
      setOcupado(false);
      return;
    }
    window.location.reload();
  };

  const enviarE = async () => {
    setOcupado(true);
    setErroGeral("");
    try {
      const r = await acoes.enviar(id, chave.current);
      if (r.erro) {
        setErroGeral(r.erro);
        setOcupado(false);
        return;
      }
      window.location.reload();
    } catch {
      setErroGeral("Sem conexão. Toque em “Enviar checklist” de novo: o envio não duplica.");
      setOcupado(false);
    }
  };

  const total = itens.length;
  const emExecucao = props.estado === "EM_EXECUCAO" && props.assumidaPor === props.sou;
  const cab = (centro: string, direita: React.ReactNode) => (
    <header className="lg:border-b lg:border-linha lg:bg-white">
      <div className="mx-auto flex h-16 w-full max-w-[1120px] items-center gap-3 px-5 lg:h-[72px] lg:px-0">
        <Link href="/checklists" aria-label="Sair e continuar depois" className="flex h-11 w-11 flex-none items-center justify-center rounded-xl text-espresso lg:hidden"><IconeX tamanho={24} /></Link>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-horizontal.svg" alt="Panduno" className="hidden h-12 w-[154px] lg:block" />
        <div className="min-w-0 flex-1 text-center">
          <p className="truncate text-[15px] font-bold">{props.nome}</p>
          <p className="hidden text-[13px] text-suave lg:block">{centro}</p>
        </div>
        {direita}
      </div>
    </header>
  );

  // ---- tela de enviado (ref 06) ou rotina de outra pessoa ----
  if (enviada) return <Enviado nome={props.nome} saida={props.saida} itens={itens} id={id} apagar={acoes.apagarFoto} />;
  if (props.estado === "CANCELADA") return <Aviso titulo="Rotina dispensada" texto="O gerente dispensou esta rotina. O que foi respondido continua guardado." />;
  if (props.estado !== "ABERTA" && !emExecucao) return <Aviso titulo={`Com ${props.assumidaPorNome ?? "outra pessoa"}`} texto="Essa rotina está no nome de outra pessoa. Se precisar assumir, peça ao gerente para passar para você." />;

  // ---- assumir (ref 02) ----
  if (props.estado === "ABERTA") {
    return (
      <Moldura>
        <div className="mx-auto flex min-h-screen w-full max-w-[640px] flex-col gap-4 px-5 pb-6 pt-4">
          <Link href="/checklists" className="link-texto -ml-1 self-start text-[15px] no-underline"><span className="rotate-180"><IconeSeta tamanho={18} /></span>Hoje</Link>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-suave">{props.setor} · {props.turno}</p>
            <h1 className="text-[30px] leading-tight">{props.nome}</h1>
            <p className={`inline-flex items-center gap-1.5 self-start rounded-full px-3 py-1.5 text-sm font-bold ${props.vencida ? "bg-alerta-fundo text-alerta" : "bg-mel-claro text-mel-escuro"}`}>Até {props.prazo} · {props.falta}</p>
          </div>
          <ol className="flex flex-col rounded-3xl border-2 border-borda bg-white px-4">
            {itens.map((i, n) => (
              <li key={i.id} className="flex min-h-[54px] items-center gap-4 border-b-2 border-linha py-2 last:border-b-0">
                <span className="w-4 text-sm font-semibold text-suave">{n + 1}</span>
                <span className="flex-1 text-[16px]">{i.nome}</span>
                {i.critico && <span className="rounded-full bg-alerta px-2.5 py-0.5 text-[12px] font-bold text-white">Crítico</span>}
                {!i.obrigatorio && <span className="text-[13px] text-suave">Opcional</span>}
              </li>
            ))}
          </ol>
          <p className="flex items-start gap-3 rounded-2xl bg-salvia-claro p-4 text-[15px]"><span className="mt-0.5 text-salvia-escuro">•</span><span><strong>Ninguém assumiu ainda.</strong> Ao assumir, o checklist fica no seu nome e cada resposta é salva na hora.</span></p>
          {erroGeral && <p role="alert" className="text-sm font-semibold text-alerta">{erroGeral}</p>}
          <div className="mt-auto flex flex-col gap-3 pt-6">
            <button className="btn-cta btn-cta-lg w-full" disabled={ocupado} onClick={assumirE}>{ocupado ? "Assumindo..." : "Assumir e começar"}</button>
            <p className="text-center text-[13px] text-suave">Modelo “{props.nome}”{props.versaoModelo ? `, versão ${props.versaoModelo}` : ""}</p>
          </div>
        </div>
      </Moldura>
    );
  }

  const barra = (
    <div className="mx-auto flex w-full max-w-[1120px] gap-1 px-5 pt-3 lg:px-0 lg:pt-6" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(passo, total)} aria-label="Progresso do checklist">
      {itens.map((i, n) => {
        const feito = local[i.id].estado === "salvo" || (i.tipo === "FOTO" && local[i.id].fotos.length > 0);
        const cor = n === passo ? "bg-terracota-escuro" : feito ? "bg-folha" : passo === total && !i.obrigatorio ? "bg-folha" : "bg-borda";
        return <span key={i.id} className={`h-1.5 flex-1 rounded-full ${cor}`} />;
      })}
    </div>
  );

  // ---- conferir e enviar (ref 05) ----
  if (passo >= total) {
    const falhas = itens.filter((i) => {
      const a = avaliarLocal(i, local[i.id]).a;
      return i.critico && a?.veredito === "FAILED";
    });
    const respondidos = itens.filter((i) => local[i.id].estado === "salvo" || (i.tipo === "FOTO" && local[i.id].fotos.length > 0)).length;
    const faltam = itens.filter((i) => i.obrigatorio && !(local[i.id].estado === "salvo" || (i.tipo === "FOTO" && local[i.id].fotos.length > 0))).length;
    return (
      <Moldura>
        {cab(`${props.setor} · até ${props.prazo}`, <Link href="/checklists" className="hidden text-[15px] font-semibold underline underline-offset-4 lg:block">Sair e continuar depois</Link>)}
        {barra}
        <div className="mx-auto flex w-full max-w-[640px] flex-col gap-4 px-5 pb-8 pt-5 lg:max-w-[760px] lg:px-0">
          <div>
            <h1 className="text-[30px] leading-tight">Confira antes de enviar</h1>
            <p className="text-suave">{respondidos} de {total} itens respondidos. Toque em um item para mudar.</p>
          </div>
          {falhas.length > 0 && (
            <div role="alert" className="flex items-start gap-3 rounded-2xl border-2 border-alerta-borda bg-alerta-claro p-4 text-[15px] text-alerta">
              <IconeAlerta className="mt-0.5" tamanho={22} />
              <span><strong>{falhas.length} {falhas.length === 1 ? "falha crítica" : "falhas críticas"}:</strong> {falhas.map((f) => `${f.equipamentoNome ?? f.nome} a ${valorLocal(f, local[f.id])}${f.limite ? ` (limite ${f.limite})` : ""}`).join("; ")}. Ao enviar, o Panduno abre um plano de ação.</span>
            </div>
          )}
          <ul className="flex flex-col rounded-3xl border-2 border-borda bg-white px-4">
            {itens.map((i, n) => {
              const a = avaliarLocal(i, local[i.id]).a;
              const falhou = i.critico && a?.veredito === "FAILED";
              const sub = [falhou ? "Falha crítica" : a?.veredito === "FAILED" ? "Fora do esperado" : a?.motivo === "OK" && i.limite ? "Dentro do limite" : "", local[i.id].fotos.length > 0 ? "com foto" : ""].filter(Boolean).join(" · ");
              return (
                <li key={i.id} className="border-b-2 border-linha last:border-b-0">
                  <button type="button" onClick={() => setPasso(n)} className="flex min-h-[56px] w-full items-center gap-3 py-2 text-left">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[16px]">{i.equipamentoNome ?? i.nome.replace(/:.*/, "")}</span>
                      {sub && <span className={`text-[12px] ${falhou ? "font-semibold text-alerta" : "text-suave"}`}>{sub}</span>}
                    </span>
                    <span className={`max-w-[45%] truncate text-right text-[16px] ${i.obrigatorio || local[i.id].estado === "salvo" ? "font-bold" : "text-suave"} ${falhou ? "text-alerta" : ""}`}>{valorLocal(i, local[i.id])}</span>
                    <IconeSeta tamanho={18} className="text-suave" />
                  </button>
                </li>
              );
            })}
          </ul>
          {faltam > 0 && <p role="alert" className="text-sm font-semibold text-alerta">Falta responder {faltam} {faltam === 1 ? "item obrigatório" : "itens obrigatórios"}. Toque no item para responder.</p>}
          {erroGeral && <p role="alert" className="text-sm font-semibold text-alerta">{erroGeral}</p>}
          <button className="btn-cta btn-cta-lg mt-4 w-full lg:self-start lg:px-10" disabled={ocupado || faltam > 0} onClick={enviarE}>{ocupado ? "Enviando..." : "Enviar checklist"}</button>
        </div>
      </Moldura>
    );
  }

  // ---- um item por tela (refs 03, 04, 14) ----
  const i = itens[passo];
  const l = local[i.id];
  const { erro, a } = avaliarLocal(i, l);
  const estouroCritico = i.critico && a?.veredito === "FAILED" && (a.motivo === "ACIMA_DO_LIMITE" || a.motivo === "ABAIXO_DO_LIMITE");
  const foraSimples = !estouroCritico && a?.veredito === "FAILED";
  const proximo = async () => {
    const ok = i.tipo === "FOTO" || l.estado === "salvo" || (await salvarItem(i, l));
    if (!ok && i.obrigatorio) return;
    if (!ok && l.estado === "erro" && l.erro && (l.numero || l.inteiro)) return;
    if (i.obrigatorio && exigeFoto(i) && l.fotos.length < Math.max(i.fotoMin, i.tipo === "FOTO" ? 1 : 0)) {
      muda(i.id, { estado: "erro", erro: "Falta a foto." });
      return;
    }
    setPasso(passo + 1);
  };
  const campoFoto = exigeFoto(i) && (
    <BlocoFoto key={i.id} item={i} fotos={l.fotos} executionId={id} aoMudar={(fotos) => muda(i.id, { fotos })} apagar={(fid) => acoes.apagarFoto(id, i.id, fid)} />
  );
  const direita = <Link href="/checklists" className="hidden text-[15px] font-semibold underline underline-offset-4 lg:block">Sair e continuar depois</Link>;
  return (
    <Moldura>
      {cab(`${props.setor} · até ${props.prazo} · item ${passo + 1} de ${total}`, <><span className="text-sm font-bold text-suave lg:hidden">{passo + 1} de {total}</span>{direita}</>)}
      {barra}
      <div className="mx-auto flex w-full max-w-[640px] flex-1 flex-col gap-4 px-5 pb-6 pt-4 lg:max-w-[1120px] lg:grid lg:grid-cols-[minmax(0,560px)_380px] lg:justify-between lg:items-start lg:gap-12 lg:px-0 lg:pt-8">
        <div className="flex flex-col gap-4">
          {i.pedido && <p role="status" className="rounded-2xl bg-mel-claro p-3.5 text-[15px] text-mel-escuro"><strong>A revisão pediu uma nova foto.</strong> {i.pedido.instrucao}</p>}
          <div className="flex flex-wrap gap-2">
            {i.equipamentoNome && <span className="pill pill-mel !py-1 !text-[13px]">{i.equipamentoNome}</span>}
            {i.critico ? <span className="rounded-full bg-alerta px-3 py-1 text-[13px] font-bold text-white">Crítico</span> : <span className="pill pill-bege !py-1">{i.obrigatorio ? "Obrigatório" : "Opcional"}</span>}
          </div>
          <h1 className="text-[28px] leading-[1.15] lg:text-[34px]">{i.titulo}</h1>
          {i.limite && <p className="text-[16px] text-suave">O limite é {i.limite}.</p>}

          {i.tipo === "SIM_NAO" && (
            <div className="grid grid-cols-2 gap-3" role="group" aria-label="Resposta">
              {([true, false] as const).map((v) => {
                const on = l.booleano === v;
                return (
                  <button key={String(v)} type="button" aria-pressed={on} onClick={() => void salvarItem(i, l, { booleano: v })} className={`flex h-[88px] items-center justify-center gap-2 rounded-[20px] border-[3px] text-[24px] font-bold transition ${on ? (v ? "border-folha bg-folha text-white" : "border-espresso bg-espresso text-marfim") : "border-campo bg-white text-espresso"}`}>
                    {v ? <IconeCheck tamanho={24} traco={3} /> : <IconeX tamanho={22} />}{v ? "Sim" : "Não"}
                  </button>
                );
              })}
            </div>
          )}
          {i.tipo === "ESCOLHA" && (
            <div className="flex flex-col gap-2" role="group" aria-label="Opções">
              {i.opcoes.map((o) => (
                <button key={o} type="button" aria-pressed={l.escolha === o} onClick={() => void salvarItem(i, l, { escolha: o })} className={`flex min-h-[60px] items-center justify-between rounded-2xl border-[3px] px-5 text-left text-[18px] font-bold ${l.escolha === o ? "border-espresso bg-espresso text-marfim" : "border-campo bg-white"}`}>{o}{l.escolha === o && <IconeCheck />}</button>
              ))}
            </div>
          )}
          {(i.tipo === "NUMERO" || i.tipo === "CONTAGEM") && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="resp-num" className="rotulo">{i.tipo === "NUMERO" ? "Temperatura e valor" : "Quantidade"}</label>
              <div className={`flex h-[84px] items-center gap-3 rounded-[20px] border-[3px] bg-white px-5 ${estouroCritico ? "border-alerta" : "border-campo focus-within:border-espresso"}`}>
                <input
                  id="resp-num"
                  inputMode={i.tipo === "NUMERO" ? "decimal" : "numeric"}
                  autoComplete="off"
                  value={i.tipo === "NUMERO" ? l.numero : l.inteiro}
                  onChange={(e) => muda(i.id, i.tipo === "NUMERO" ? { numero: e.target.value, estado: "limpo", erro: "" } : { inteiro: e.target.value, estado: "limpo", erro: "" })}
                  onBlur={() => void ((i.tipo === "NUMERO" ? l.numero : l.inteiro) !== "" || l.estado === "salvo" ? salvarItem(i, l) : undefined)}
                  className="min-w-0 flex-1 bg-transparent text-[40px] font-bold outline-none placeholder:text-borda"
                  placeholder={i.tipo === "NUMERO" ? "0,0" : "0"}
                  aria-describedby="resp-aviso"
                />
                {i.unidade && <span className="text-[24px] font-bold text-suave">{i.unidade}</span>}
              </div>
            </div>
          )}
          {i.tipo === "TEXTO" && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="resp-txt" className="rotulo">Sua resposta</label>
              <textarea id="resp-txt" value={l.texto} rows={4} onChange={(e) => muda(i.id, { texto: e.target.value, estado: "limpo", erro: "" })} onBlur={() => void (l.texto.trim() || l.estado === "salvo" ? salvarItem(i, l) : undefined)} className="campo !h-auto py-3" />
            </div>
          )}

          <div id="resp-aviso" aria-live="polite" className="flex flex-col gap-2">
            {erro && l.estado !== "limpo" && <p className="text-sm font-semibold text-alerta">{erro}</p>}
            {estouroCritico && (
              <p role="alert" className="flex items-start gap-3 rounded-2xl border-2 border-alerta-borda bg-alerta-claro p-4 text-[15px] text-alerta"><IconeAlerta className="mt-0.5" /><span><strong>{a?.motivo === "ACIMA_DO_LIMITE" ? "Acima do limite." : "Abaixo do limite."}</strong> Este item é crítico. Quando você enviar o checklist, o Panduno abre um plano de ação para corrigir.</span></p>
            )}
            {foraSimples && <p className="rounded-2xl bg-mel-claro p-3.5 text-[15px] text-mel-escuro"><strong>Fora do esperado.</strong> Você pode continuar: o resultado vai para a revisão.</p>}
          </div>

          <div className="lg:hidden">{campoFoto}</div>

          {(i.tipo === "SIM_NAO" || i.tipo === "NUMERO" || i.tipo === "CONTAGEM" || i.tipo === "ESCOLHA" || i.tipo === "FOTO") && <Observacao key={i.id} item={i} valor={l.observacao} aoMudar={(v) => muda(i.id, { observacao: v })} aoSair={() => void (l.estado === "salvo" ? salvarItem(i, l) : undefined)} aberto={!!l.observacao || exigeFoto(i)} />}

          <p className="flex min-h-6 items-center gap-1.5 text-[14px] font-semibold text-salvia-escuro" role="status">
            {l.estado === "salvo" && <><IconeCheck tamanho={16} />{l.fotos.length > 0 ? "Resposta e foto salvas" : "Resposta salva"}</>}
            {l.estado === "salvando" && <span className="text-suave">Salvando...</span>}
            {l.estado === "erro" && l.erro && !erro && <span className="text-alerta">{l.erro} <button type="button" className="underline" onClick={() => void salvarItem(i, l)}>Tentar de novo</button></span>}
          </p>
          {erroGeral && (
            <p role="alert" className="rounded-2xl bg-alerta-claro p-3.5 text-[15px] font-semibold text-alerta">{erroGeral} <button type="button" onClick={() => window.location.reload()} className="underline">Ver a versão mais recente</button></p>
          )}
          <div className="mt-auto flex gap-3 pt-4 lg:mt-2 lg:justify-start">
            <button type="button" className="btn-sec !h-[58px] min-w-[104px] !text-[17px] lg:!px-12" disabled={passo === 0} onClick={() => setPasso(passo - 1)}>Voltar</button>
            <button type="button" className="btn-cta btn-cta-lg flex-1 lg:max-w-[240px]" onClick={proximo} disabled={l.estado === "salvando"}>{passo === total - 1 ? "Conferir" : "Próximo"}<IconeSeta /></button>
          </div>
        </div>
        <aside className="hidden lg:block">{campoFoto}</aside>
      </div>
    </Moldura>
  );
}

function valorLocal(i: ItemCliente, l: Local): string {
  if (i.tipo === "SIM_NAO") return l.booleano === null ? "Sem resposta" : l.booleano ? "Sim" : "Não";
  if (i.tipo === "ESCOLHA") return l.escolha || "Sem resposta";
  if (i.tipo === "NUMERO") return l.numero ? `${l.numero.replace(".", ",")}${i.unidade ? ` ${i.unidade}` : ""}` : "Sem resposta";
  if (i.tipo === "CONTAGEM") return l.inteiro || "Sem resposta";
  if (i.tipo === "TEXTO") return l.texto.trim() || "Nenhuma";
  return `${l.fotos.length} ${l.fotos.length === 1 ? "foto" : "fotos"}`;
}

function Moldura({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-screen flex-col bg-creme">{children}</div>;
}

function Aviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <Moldura>
      <div className="mx-auto flex w-full max-w-[560px] flex-col items-start gap-4 px-5 pt-16">
        <Simbolo tamanho={72} />
        <h1 className="text-[30px]">{titulo}</h1>
        <p className="text-[17px]">{texto}</p>
        <Link href="/checklists" className="btn-cta">Voltar para Hoje</Link>
      </div>
    </Moldura>
  );
}

function Observacao({ item, valor, aoMudar, aoSair, aberto }: { item: ItemCliente; valor: string; aoMudar: (v: string) => void; aoSair: () => void; aberto: boolean }) {
  const [vis, setVis] = useState(aberto);
  const rotulo = item.tipo === "NUMERO" || exigeFoto(item) ? "O que você viu?" : "Observação";
  if (!vis) return <button type="button" onClick={() => setVis(true)} className="link-texto self-start text-[16px]">Escrever uma observação</button>;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="resp-obs" className="rotulo">{rotulo} <span className="font-normal text-suave">(opcional)</span></label>
      <input id="resp-obs" value={valor} maxLength={500} onChange={(e) => aoMudar(e.target.value)} onBlur={aoSair} className="campo" />
    </div>
  );
}

// Upload com progresso real (XMLHttpRequest) e "Tentar de novo" sem perder o arquivo escolhido.
function BlocoFoto({ item, fotos, executionId, aoMudar, apagar }: { item: ItemCliente; fotos: FotoCliente[]; executionId: string; aoMudar: (f: FotoCliente[]) => void; apagar: (id: string) => Promise<Estado> }) {
  const galeria = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [progresso, setProgresso] = useState<number | null>(null);
  const [erro, setErro] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const teto = Math.max(item.fotoMax, item.fotoMin, 1);
  const minimo = Math.max(item.fotoMin, item.tipo === "FOTO" ? 1 : 0);
  const combinaComPedido = !!item.pedido;

  const enviar = useCallback(
    (f: File) => {
      setArquivo(f);
      setErro("");
      setProgresso(0);
      const form = new FormData();
      form.set("alvo", "item");
      form.set("execucaoId", executionId);
      form.set("itemId", item.id);
      form.set("arquivo", f);
      const x = new XMLHttpRequest();
      x.open("POST", "/api/evidencias");
      x.upload.onprogress = (e) => e.lengthComputable && setProgresso(Math.round((e.loaded / e.total) * 100));
      x.onerror = () => {
        setProgresso(null);
        setErro("Sem conexão. A foto não subiu.");
      };
      x.onload = () => {
        setProgresso(null);
        let corpo: { id?: string; url?: string; erro?: string } = {};
        try {
          corpo = JSON.parse(x.responseText);
        } catch {}
        if (x.status === 200 && corpo.id && corpo.url) {
          setArquivo(null);
          aoMudar(combinaComPedido ? [{ id: corpo.id, url: corpo.url, exemplo: false }] : [...fotos, { id: corpo.id, url: corpo.url, exemplo: false }]);
        } else setErro(corpo.erro ?? "Não foi possível enviar a foto.");
      };
      x.send(form);
    },
    [aoMudar, combinaComPedido, executionId, fotos, item.id],
  );

  const escolher = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) enviar(f);
  };
  const cheio = fotos.length >= teto && !combinaComPedido;
  return (
    <section className="flex flex-col gap-2.5 rounded-[20px] lg:border-2 lg:border-borda lg:bg-white lg:p-5" aria-label="Foto">
      <div className="flex items-baseline justify-between"><h2 className="font-sans text-[16px] font-bold">{item.fotoInstrucao ?? "Foto"}</h2><span className="text-[14px] text-suave">{minimo > 0 ? "Obrigatória" : "Opcional"}</span></div>
      {fotos.length === 0 && progresso === null && <div className="flex h-[140px] items-center justify-center rounded-2xl border-2 border-dashed border-tracejado bg-creme text-[15px] text-suave lg:h-[180px]">Nenhuma foto ainda</div>}
      <div className={fotos.length > 1 ? "grid grid-cols-2 gap-2" : "flex flex-col gap-2"}>
        {fotos.map((f) => (
          <div key={f.id} className="relative overflow-hidden rounded-2xl bg-borda">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f.url} alt="Foto enviada" className="aspect-[4/3] w-full object-cover" />
            {f.exemplo && <span className="absolute bottom-3 left-3 rounded-full bg-espresso px-3 py-1 text-[12px] font-bold text-marfim">Foto de exemplo</span>}
            {!combinaComPedido && (
              <button type="button" aria-label="Apagar esta foto" onClick={async () => { const r = await apagar(f.id); if (!r.erro) aoMudar(fotos.filter((x) => x.id !== f.id)); }} className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-espresso"><IconeX tamanho={18} /></button>
            )}
          </div>
        ))}
      </div>
      {progresso !== null && (
        <div role="progressbar" aria-valuenow={progresso} aria-valuemin={0} aria-valuemax={100} aria-label="Enviando a foto" className="flex flex-col gap-1">
          <div className="h-2.5 overflow-hidden rounded-full bg-linha"><span className="block h-full rounded-full bg-terracota-escuro transition-all" style={{ width: `${progresso}%` }} /></div>
          <span className="text-[13px] font-semibold text-suave">Enviando a foto... {progresso}%</span>
        </div>
      )}
      {erro && (
        <p role="alert" className="text-sm font-semibold text-alerta">{erro} {arquivo && <button type="button" className="underline" onClick={() => enviar(arquivo)}>Tentar de novo</button>}</p>
      )}
      <p className="text-[13px] text-suave">A foto é salva sem a localização.</p>
      {!cheio && progresso === null && (
        <div className="flex flex-wrap gap-2">
          <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" onChange={escolher} aria-label="Tirar foto com a câmera" />
          <input ref={galeria} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={escolher} aria-label="Escolher foto do aparelho" />
          <button type="button" className="btn-sec !h-12 flex-1 whitespace-nowrap lg:flex-none" onClick={() => camera.current?.click()}><IconeCamera />{fotos.length ? "Tirar outra" : "Tirar foto"}</button>
          <button type="button" className="btn-leve hidden !h-12 lg:inline-flex" onClick={() => galeria.current?.click()}>Escolher foto do computador</button>
          <button type="button" className="btn-leve !h-12 lg:hidden" onClick={() => galeria.current?.click()}>Da galeria</button>
        </div>
      )}
      <p className="hidden text-[13px] text-suave lg:block">No computador a foto vem de um arquivo. Para fotografar na hora, continue este checklist no celular: as respostas já estão salvas.</p>
    </section>
  );
}

function Enviado(props: { nome: string; saida: SaidaCliente; itens: ItemCliente[]; id: string; apagar: Acoes["apagarFoto"] }) {
  const s = props.saida;
  const pedidos = props.itens.filter((i) => i.pedido);
  return (
    <Moldura>
      <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col items-center gap-4 px-5 pb-8 pt-8">
        <div className="relative">
          <div className="flex h-[150px] w-[150px] items-end justify-center overflow-hidden rounded-full bg-iniciais">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/mascote.png" alt="" className="w-[118px]" style={{ marginBottom: -5 }} />
          </div>
          <span className="absolute -bottom-1 -right-1 flex h-11 w-11 items-center justify-center rounded-full border-4 border-creme bg-folha text-white"><IconeCheck tamanho={22} traco={3} /></span>
        </div>
        <h1 className="text-[34px]">Checklist enviado!</h1>
        <div className="flex flex-col items-center gap-2 text-center">
          <p className="text-suave">{props.nome} · às {s.enviadoEm}</p>
          <span className={`pill !px-4 !py-1.5 !text-[14px] ${s.atraso ? "pill-mel" : "bg-salvia-borda text-salvia-texto"}`}>{s.atraso ? "Enviado com atraso" : "Dentro do prazo"}</span>
        </div>
        {pedidos.map((i) => (
          <PedidoDeFoto key={i.id} item={i} id={props.id} apagar={props.apagar} />
        ))}
        {s.planos.map((p) => (
          <section key={p.id} className="flex w-full flex-col gap-3 rounded-3xl border-2 border-alerta-borda bg-alerta-claro p-4" aria-label="Plano de ação aberto">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-alerta text-white"><IconePlano /></span>
              <div className="flex flex-col">
                <span className="text-[13px] font-bold text-alerta">Plano de ação aberto</span>
                <span className="font-titulo text-[19px] font-semibold leading-tight">{p.titulo}</span>
                <span className="text-sm text-suave">Marcou {p.marcou}.{p.limite ? ` O limite é ${p.limite}.` : ""}</span>
              </div>
            </div>
            <dl className="flex flex-col gap-2 border-t-2 border-alerta-borda pt-3 text-[15px]">
              <div className="flex justify-between"><dt className="text-suave">Responsável</dt><dd className="font-bold">{p.responsavel}</dd></div>
              <div className="flex justify-between"><dt className="text-suave">Prazo para corrigir</dt><dd className="font-bold">{p.prazo}</dd></div>
            </dl>
            <Link href={`/planos?p=${p.id}`} className="btn-sec w-full">Ver o plano de ação</Link>
          </section>
        ))}
        {s.proxima && (
          <section className="w-full rounded-3xl border-2 border-borda bg-white p-4">
            <p className="text-[13px] font-semibold text-suave">Sua próxima tarefa</p>
            <p className="font-titulo text-[20px] font-semibold leading-tight">{s.proxima.nome}</p>
            <p className="text-sm text-suave">{s.proxima.quando}</p>
          </section>
        )}
        <div className="mt-auto flex w-full flex-col items-center gap-3 pt-6">
          <Link href="/checklists" className="btn-cta btn-cta-lg w-full">Voltar para Hoje</Link>
          <p className="text-[14px] text-suave">Agora a gerência confere as respostas e as fotos.</p>
        </div>
      </div>
    </Moldura>
  );
}

function IconePlano() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 20.5v-16M6 5h11l-2.5 3.5L17 12H6" /></svg>
  );
}


function PedidoDeFoto({ item, id, apagar }: { item: ItemCliente; id: string; apagar: Acoes["apagarFoto"] }) {
  const [fotos, setFotos] = useState<FotoCliente[]>(item.fotos);
  const [enviada, setEnviada] = useState(false);
  return (
    <section className="flex w-full flex-col gap-3 rounded-3xl border-2 border-mel bg-mel-claro p-4" aria-label="Nova foto pedida">
      <p className="text-[15px]"><strong>A revisão pediu uma nova foto de {item.equipamentoNome ?? item.nome}.</strong> {item.pedido?.instrucao}</p>
      {enviada ? <p role="status" className="font-semibold text-salvia-escuro">Foto enviada. A primeira continua guardada no histórico.</p> : (
        <BlocoFoto item={item} fotos={fotos} executionId={id} apagar={(fid) => apagar(id, item.id, fid)} aoMudar={(f) => { setFotos(f); setEnviada(true); }} />
      )}
    </section>
  );
}
