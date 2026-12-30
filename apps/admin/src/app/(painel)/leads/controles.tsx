"use client";

import { useState, useTransition } from "react";
import { STATUS_LEAD } from "@/lib/leads";
import { anotarParada, pediuParaParar, type Situacao } from "@/lib/contato";
import { Pill } from "@/components/pill";
import { alterarStatus, chamarNoWhatsapp, pediuParar, salvarDemo, salvarNotas } from "./actions";

// `comTexto` só vem para quem pegou o checklist; nos outros assuntos o número continua sendo o link de sempre.
export function Contato({ id, situacao, comTexto, semTexto }: { id: string; situacao: Situacao; comTexto?: string; semTexto: string }) {
  const [pendente, iniciar] = useTransition();
  const [recusa, setRecusa] = useState<"chamado" | "parou" | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState("");
  const vista = situacao === "parou" ? situacao : (recusa ?? situacao);
  if (vista === "parou") return <Pill tom="bege" className="mt-1.5 !text-xs">Pediu para parar</Pill>;

  // O link abre sozinho; a marcação corre junto e não muda o endereço antes de ele abrir.
  const marcar = () =>
    iniciar(async () => {
      setErro("");
      try {
        const r = await chamarNoWhatsapp(id);
        if (r !== "marcado") setRecusa(r);
      } catch {
        setErro("Não foi possível marcar como chamado. Mude o status para Em contato.");
      }
    });
  const parar = () =>
    iniciar(async () => {
      setErro("");
      try {
        await pediuParar(id);
        setConfirmando(false);
      } catch {
        setErro("Não foi possível salvar. Tente de novo.");
      }
    });

  return (
    <div className="mt-1.5 flex w-44 flex-col items-start gap-1.5">
      {comTexto &&
        (vista === "por-chamar" ? (
          <a className="btn !h-11 !px-3 !text-[13px]" href={comTexto} target="_blank" rel="noreferrer" onClick={marcar} onAuxClick={(e) => e.button === 1 && marcar()}>
            Chamar no WhatsApp
          </a>
        ) : (
          <a className="btn-sec !px-3 !text-[13px]" href={semTexto} target="_blank" rel="noreferrer">Abrir conversa</a>
        ))}
      {recusa && <p role="alert" className="text-xs text-alerta">Este número já tinha sido chamado. Não envie a mensagem de novo.</p>}
      {confirmando ? (
        <div role="group" aria-label="Confirmar o pedido para parar" className="flex flex-col gap-1.5 rounded-xl bg-marfim p-2.5">
          <p className="text-[13px]">Não chamar mais este número? Todos os cadastros dele vão para Perdido.</p>
          <button type="button" className="btn !px-3 !text-[13px]" disabled={pendente} onClick={parar}>{pendente ? "Salvando..." : "Sim, não chamar"}</button>
          <button type="button" autoFocus className="btn-sec !px-3 !text-[13px]" disabled={pendente} onClick={() => setConfirmando(false)}>Cancelar</button>
        </div>
      ) : (
        <button type="button" className="min-h-11 text-[13px] font-semibold text-suave underline" onClick={() => setConfirmando(true)}>Pediu para parar</button>
      )}
      {erro && <p role="alert" className="text-xs text-alerta">{erro}</p>}
    </div>
  );
}

// Status e data da demonstração andam juntos: a data só aparece (e só vale) em "Demonstração marcada".
export function StatusEDemo({ id, status, demoEm }: { id: string; status: string; demoEm: string }) {
  const [pendente, iniciar] = useTransition();
  const [valor, setValor] = useState(status);
  // Os botões do WhatsApp também mudam o status: o seletor acompanha o que veio do servidor.
  const [visto, setVisto] = useState(status);
  if (status !== visto) {
    setVisto(status);
    setValor(status);
  }
  const [demo, setDemo] = useState(demoEm);
  const [salvo, setSalvo] = useState(demoEm);
  const [erro, setErro] = useState("");
  return (
    <div className="flex min-w-48 flex-col gap-1.5">
      <select
        aria-label="Status do lead"
        className="campo !min-h-10 w-auto !py-1 font-semibold"
        value={valor}
        disabled={pendente}
        onChange={(e) => {
          const novo = e.target.value;
          const anterior = valor;
          setValor(novo);
          setErro("");
          iniciar(async () => {
            try {
              await alterarStatus(id, novo);
            } catch {
              setValor(anterior);
              setErro("Não foi possível mudar o status.");
            }
          });
        }}
      >
        {STATUS_LEAD.map((s) => (
          <option key={s.valor} value={s.valor}>{s.rotulo}</option>
        ))}
      </select>
      {valor === "DEMO_MARCADA" && (
        <div className="flex flex-col gap-1">
          <input
            type="datetime-local"
            aria-label="Data e hora da demonstração"
            className="campo !min-h-10 !py-1"
            value={demo}
            onChange={(e) => setDemo(e.target.value)}
          />
          {demo !== salvo && (
            <button
              className="btn-sec !h-9 self-start !px-3 !text-[13px]"
              disabled={pendente}
              onClick={() =>
                iniciar(async () => {
                  try {
                    await salvarDemo(id, demo);
                    setSalvo(demo);
                    setErro("");
                  } catch {
                    setErro("Data inválida.");
                  }
                })
              }
            >
              {pendente ? "Salvando..." : "Salvar data"}
            </button>
          )}
        </div>
      )}
      {erro && <p role="alert" className="text-xs text-alerta">{erro}</p>}
    </div>
  );
}

export function Notas({ id, notas }: { id: string; notas: string }) {
  const [texto, setTexto] = useState(notas);
  const [salvo, setSalvo] = useState(notas);
  const [pendente, iniciar] = useTransition();
  const sujo = texto.trim() !== salvo.trim();
  // "Pediu para parar" também escreve na nota: acompanha o servidor sem perder o que está sendo digitado.
  const [vista, setVista] = useState(notas);
  if (notas !== vista) {
    setVista(notas);
    setSalvo(notas);
    if (!sujo) setTexto(notas);
    else if (pediuParaParar(notas) && !pediuParaParar(vista)) setTexto(anotarParada(texto));
  }
  return (
    <div className="flex min-w-56 flex-col gap-1">
      <textarea
        aria-label="Notas"
        rows={2}
        maxLength={5000}
        className="campo"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Anotações"
      />
      {sujo && (
        <button
          className="btn-sec !h-9 self-start !px-3 !text-[13px]"
          disabled={pendente}
          onClick={() =>
            iniciar(async () => {
              await salvarNotas(id, texto, salvo);
              setSalvo(texto);
            })
          }
        >
          {pendente ? "Salvando..." : "Salvar nota"}
        </button>
      )}
    </div>
  );
}
