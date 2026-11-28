"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useId, useState } from "react";
import { CampoPrints, enviarMultipart, usePrints } from "@/components/anexador";
import { Dialogo } from "@/components/dialogo";
import { IconeCheck } from "@/components/icones";
import { EMAIL_SUPORTE, hrefSuporte } from "@/lib/suporte";
import { MAX_ASSUNTO, MAX_TEXTO, ROTULO_TIPO, TIPOS, type Tipo } from "@/lib/chamados/regras";

// "Falar com o suporte" abre este diálogo por cima da página em que a pessoa está, em qualquer tela.
// Um provedor só por tela: os botões (menu, rodapé, atalhos) chamam abrir() e o diálogo vive fora deles.
// `predefinido` abre o diálogo já com o tipo e o assunto escolhidos (ex.: "Quero conhecer o módulo X").
type Predefinido = { tipo?: Tipo; assunto?: string };
const Ctx = createContext<((p?: Predefinido) => void) | null>(null);

export function SuporteProvider({ nomeLoja, children }: { nomeLoja: string; children: React.ReactNode }) {
  const [aberto, setAberto] = useState(false);
  const [predefinido, setPredefinido] = useState<Predefinido>({});
  const abrir = useCallback((p?: Predefinido) => {
    setPredefinido(p ?? {});
    setAberto(true);
  }, []);
  return (
    <Ctx.Provider value={abrir}>
      {children}
      <Dialogo aberto={aberto} aoFechar={() => setAberto(false)} titulo="Falar com o suporte">
        <Formulario nomeLoja={nomeLoja} predefinido={predefinido} aoFechar={() => setAberto(false)} />
      </Dialogo>
    </Ctx.Provider>
  );
}

export function BotaoSuporte({ className, children, aoClicar, predefinido }: { className: string; children: React.ReactNode; aoClicar?: () => void; predefinido?: Predefinido }) {
  const abrir = useContext(Ctx);
  // Sem provedor (tela sem loja) cai no e-mail: nunca deixa a pessoa sem caminho.
  if (!abrir) return <a href={hrefSuporte()} className={className}>{children}</a>;
  return (
    <button type="button" className={className} aria-haspopup="dialog" onClick={() => { aoClicar?.(); abrir(predefinido); }}>
      {children}
    </button>
  );
}

function Formulario({ nomeLoja, predefinido, aoFechar }: { nomeLoja: string; predefinido: Predefinido; aoFechar: () => void }) {
  const router = useRouter();
  const id = useId();
  const [tipo, setTipo] = useState<Tipo>(predefinido.tipo ?? "PROBLEMA");
  const [assunto, setAssunto] = useState(predefinido.assunto ?? "");
  const [descricao, setDescricao] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [codigo, setCodigo] = useState<string | null>(null);
  const prints = usePrints();

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;
    if (!descricao.trim()) {
      setErro("Conte o que está acontecendo para a gente poder ajudar.");
      return;
    }
    setErro("");
    setEnviando(true);
    const r = await enviarMultipart(
      "/api/chamados",
      {
        tipo,
        assunto,
        descricao,
        pagina: `${location.pathname}${location.search}`,
        viewport: `${window.innerWidth}x${window.innerHeight}@${window.devicePixelRatio || 1}x`,
      },
      prints.prints,
    );
    setEnviando(false);
    if (!r.ok) return setErro(r.erro);
    setCodigo(r.dados.codigo);
    router.refresh();
  }

  if (codigo) {
    return (
      <div role="status" className="flex flex-col gap-4">
        <div className="flex items-start gap-3 rounded-2xl bg-salvia-claro p-4">
          <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-folha text-white"><IconeCheck tamanho={18} traco={3} /></span>
          <div className="flex flex-col gap-1">
            <p className="font-bold">Recebemos seu chamado {codigo}</p>
            <p className="text-[15px] text-salvia-escuro">Vamos olhar e responder por aqui. Você acompanha a conversa em Chamados de suporte.</p>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link href="/chamados" onClick={aoFechar} className="btn-cta flex-1">Ver meus chamados</Link>
          <button type="button" onClick={aoFechar} className="btn-sec flex-1">Fechar</button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4" noValidate>
      <p className="text-[15px] text-suave">
        Descreva o que está acontecendo, o que podemos melhorar ou seu feedback. Você pode anexar prints para mostrar o problema. Quanto mais detalhes, mais rápido a gente resolve.
      </p>
      <fieldset className="flex flex-col gap-2" disabled={enviando}>
        <legend className="rotulo mb-2">O que é?</legend>
        <div className="flex flex-wrap gap-2">
          {TIPOS.map((t) => (
            <label key={t} className="chip has-[:checked]:border-espresso has-[:checked]:bg-espresso has-[:checked]:text-marfim has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-mel">
              <input type="radio" name={`${id}-tipo`} value={t} checked={tipo === t} onChange={() => setTipo(t)} className="sr-only" />
              {ROTULO_TIPO[t]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-assunto`} className="rotulo">Assunto <span className="font-normal text-suave">(opcional)</span></label>
        <input id={`${id}-assunto`} value={assunto} onChange={(e) => setAssunto(e.target.value)} maxLength={MAX_ASSUNTO} disabled={enviando} className="campo" placeholder="Ex.: A agenda não carrega" />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-descricao`} className="rotulo">Descrição</label>
        <textarea id={`${id}-descricao`} value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={MAX_TEXTO} rows={5} disabled={enviando} required aria-describedby={erro ? `${id}-erro` : undefined} className="campo !h-auto py-3" placeholder="O que aconteceu? Em que momento? O que você esperava ver?" />
      </div>
      <CampoPrints estado={prints} desabilitado={enviando} />
      <p className="text-[13px] text-suave">
        Junto com a mensagem, a gente recebe seu nome, a loja {nomeLoja} e a página em que você está, para achar o problema mais rápido.
      </p>
      {erro && <p id={`${id}-erro`} role="alert" className="text-sm font-semibold text-alerta">{erro}</p>}
      <button className="btn-cta w-full" disabled={enviando}>{enviando ? "Enviando..." : "Enviar para o suporte"}</button>
      <p className="text-center text-[13px] text-suave">Se o envio não funcionar, escreva para <a className="font-semibold underline" href={`mailto:${EMAIL_SUPORTE}`}>{EMAIL_SUPORTE}</a>.</p>
    </form>
  );
}
