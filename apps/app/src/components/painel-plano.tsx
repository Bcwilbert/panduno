"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Estado } from "@/lib/acao";
import { IconeCamera, IconeCheck } from "@/components/icones";

export type FotoPlano = { id: string; url: string; exemplo: boolean; legenda: string };

type Base = { id: string; versao: number };

// Sua prova (responsável): foto NOVA do mesmo equipamento + o que foi feito. A foto sobe antes, com progresso, e o
// envio usa uma chave de repetição: tocar duas vezes não manda duas vezes.
export function EnviarProva({ id, versao, instrucao, enviar }: Base & { instrucao: string; enviar: (id: string, provaId: string, texto: string, chave: string, versao: number) => Promise<Estado> }) {
  const entrada = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const [foto, setFoto] = useState<{ id: string; url: string } | null>(null);
  const [progresso, setProgresso] = useState<number | null>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState("");
  const [texto, setTexto] = useState("");
  const [pendente, iniciar] = useTransition();
  const [msg, setMsg] = useState("");
  const chave = useRef("");
  useEffect(() => {
    chave.current = crypto.randomUUID();
  }, []);

  const subir = (f: File) => {
    setArquivo(f);
    setErro("");
    setProgresso(0);
    const form = new FormData();
    form.set("alvo", "acao");
    form.set("acaoId", id);
    form.set("arquivo", f);
    const x = new XMLHttpRequest();
    x.open("POST", "/api/evidencias");
    x.upload.onprogress = (e) => e.lengthComputable && setProgresso(Math.round((e.loaded / e.total) * 100));
    x.onerror = () => { setProgresso(null); setErro("Sem conexão. A foto não subiu."); };
    x.onload = () => {
      setProgresso(null);
      let c: { id?: string; url?: string; erro?: string } = {};
      try { c = JSON.parse(x.responseText); } catch {}
      if (x.status === 200 && c.id && c.url) { setFoto({ id: c.id, url: c.url }); setArquivo(null); } else setErro(c.erro ?? "Não foi possível enviar a foto.");
    };
    x.send(form);
  };
  const escolher = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) subir(f);
  };
  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-2xl bg-salvia-claro p-4 text-[16px]"><strong className="block">O que fazer</strong>{instrucao}</p>
      <h2 className="text-[22px]">Sua prova</h2>
      {foto && (
        <div className="overflow-hidden rounded-2xl bg-borda">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={foto.url} alt="Foto da prova" className="aspect-[4/3] w-full object-cover" />
        </div>
      )}
      {!foto && progresso === null && <div className="flex h-[150px] items-center justify-center rounded-2xl border-2 border-dashed border-tracejado bg-creme text-suave">Falta a foto nova do equipamento</div>}
      {progresso !== null && (
        <div role="progressbar" aria-valuenow={progresso} aria-valuemin={0} aria-valuemax={100} aria-label="Enviando a foto" className="flex flex-col gap-1">
          <div className="h-2.5 overflow-hidden rounded-full bg-linha"><span className="block h-full rounded-full bg-terracota-escuro transition-all" style={{ width: `${progresso}%` }} /></div>
          <span className="text-[13px] font-semibold text-suave">Enviando a foto... {progresso}%</span>
        </div>
      )}
      {erro && <p role="alert" className="text-sm font-semibold text-alerta">{erro} {arquivo && <button type="button" className="underline" onClick={() => subir(arquivo)}>Tentar de novo</button>}</p>}
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] text-suave">A foto é salva sem a localização. Tem que ser uma foto nova, de depois da correção.</p>
        <input ref={entrada} type="file" accept="image/*" capture="environment" className="sr-only" onChange={escolher} aria-label="Tirar foto com a câmera" />
        <input ref={galeria} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={escolher} aria-label="Escolher foto do aparelho" />
        <div className="flex flex-none gap-2">
          <button type="button" className="btn-sec !h-12" onClick={() => entrada.current?.click()}><IconeCamera />{foto ? "Tirar outra" : "Tirar foto"}</button>
          <button type="button" className="btn-leve !h-12 max-lg:hidden" onClick={() => galeria.current?.click()}>Escolher arquivo</button>
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="plano-fez" className="rotulo">O que você fez?</label>
        <textarea id="plano-fez" value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} maxLength={500} className="campo !h-auto py-3" placeholder="Ex.: Porta mal fechada. Ajustei a borracha." />
      </div>
      {erro === "" && !foto && <p className="text-sm text-suave">Envie a foto para poder mandar a prova.</p>}
      {msg && <p role="alert" className="text-sm font-semibold text-alerta">{msg}</p>}
      <BotaoEnviar desabilitado={!foto || pendente || texto.trim().length < 5} pendente={pendente} onClick={() => iniciar(async () => { const r = await enviar(id, foto!.id, texto, chave.current, versao); setMsg(r.erro ?? ""); })} />
      <p className="text-center text-[14px] text-suave">Quem confere é outra pessoa. Você não conclui o próprio plano.</p>
    </div>
  );
}
const BotaoEnviar = ({ desabilitado, pendente, onClick }: { desabilitado: boolean; pendente: boolean; onClick: () => void }) => (
  <button type="button" className="btn-cta btn-cta-lg w-full" disabled={desabilitado} onClick={onClick}>{pendente ? "Enviando..." : "Enviar a prova"}</button>
);

export function Iniciar({ id, versao, iniciar }: Base & { iniciar: (id: string, v: number) => Promise<Estado> }) {
  const [pendente, ini] = useTransition();
  const [erro, setErro] = useState("");
  return (
    <div className="flex flex-col gap-1">
      <button type="button" className="btn-sec" disabled={pendente} onClick={() => ini(async () => setErro((await iniciar(id, versao)).erro ?? ""))}>Começar a corrigir</button>
      {erro && <p role="alert" className="text-sm font-semibold text-alerta">{erro}</p>}
    </div>
  );
}

// Conferência: verificar (prova nova aceita) ou devolver com motivo. O servidor recusa quem corrigiu e o responsável.
export function Conferir({ id, versao, nomeResponsavel, verificar, devolver }: Base & { nomeResponsavel: string; verificar: (id: string, v: number) => Promise<Estado>; devolver: (id: string, motivo: string, v: number) => Promise<Estado> }) {
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState("");
  const [devolvendo, setDevolvendo] = useState(false);
  const [motivo, setMotivo] = useState("");
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 lg:flex-row">
        <button type="button" className="btn-cta btn-cta-lg flex-1" disabled={pendente} onClick={() => iniciar(async () => setErro((await verificar(id, versao)).erro ?? ""))}><IconeCheck traco={3} />Conferir e concluir</button>
        <button type="button" className="btn-sec !h-[58px] flex-1 !text-[17px]" disabled={pendente} onClick={() => setDevolvendo((v) => !v)} aria-expanded={devolvendo}>Devolver para {nomeResponsavel.split(" ")[0]}</button>
      </div>
      {devolvendo && (
        <div className="flex flex-col gap-2 rounded-2xl bg-mel-claro p-3.5">
          <label htmlFor="devolver-motivo" className="rotulo">O que precisa ser refeito?</label>
          <input id="devolver-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} className="campo" placeholder="Ex.: a foto não deixa ler o visor" />
          <button type="button" className="btn-cta" disabled={pendente} onClick={() => iniciar(async () => { const r = await devolver(id, motivo, versao); setErro(r.erro ?? ""); })}>Devolver com este motivo</button>
        </div>
      )}
      {erro && <p role="alert" className="text-sm font-semibold text-alerta">{erro}</p>}
    </div>
  );
}

export function Prova({ f }: { f: FotoPlano }) {
  return (
    <figure className="flex flex-col gap-1.5">
      <div className="relative overflow-hidden rounded-2xl bg-borda">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={f.url} alt="Prova enviada" className="aspect-[4/3] w-full object-cover" />
        {f.exemplo && <span className="absolute bottom-3 left-3 rounded-full bg-espresso px-3 py-1 text-[12px] font-bold text-marfim">Foto de exemplo</span>}
      </div>
      <figcaption className="text-[14px] text-suave">{f.legenda}</figcaption>
    </figure>
  );
}

export function LinkPessoas() {
  return <Link href="/pessoas" className="link-texto text-[15px]">Convidar ou designar um revisor em Pessoas</Link>;
}
