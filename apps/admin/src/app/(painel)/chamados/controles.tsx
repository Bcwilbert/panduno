"use client";

import { useEffect, useState, useTransition } from "react";
import { Modal } from "@/components/modal";
import { MAX_TEXTO_CHAMADO, STATUS_CHAMADO } from "@/lib/chamados";
import { alterarStatusDoChamado, marcarLido, responder } from "./actions";

// Abrir o chamado já conta como lido para a equipe.
export function MarcarComoLido({ id }: { id: string }) {
  useEffect(() => {
    void marcarLido(id);
  }, [id]);
  return null;
}

export function Prints({ anexos }: { anexos: { id: string }[] }) {
  const [aberto, setAberto] = useState<number | null>(null);
  if (anexos.length === 0) return null;
  return (
    <>
      <ul className="flex flex-wrap gap-2">
        {anexos.map((a, n) => (
          <li key={a.id}>
            <button type="button" onClick={() => setAberto(n)} aria-haspopup="dialog" aria-label={`Ampliar print ${n + 1} de ${anexos.length}`} className="block h-[96px] w-[96px] overflow-hidden rounded-xl border-2 border-borda bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/chamados/anexo/${a.id}`} alt={`Print ${n + 1}`} loading="lazy" className="h-full w-full object-cover" />
            </button>
          </li>
        ))}
      </ul>
      <Modal aberto={aberto !== null} onFechar={() => setAberto(null)} titulo={`Print ${(aberto ?? 0) + 1} de ${anexos.length}`}>
        {aberto !== null && (
          <div className="flex flex-col gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/chamados/anexo/${anexos[aberto].id}`} alt={`Print ${aberto + 1} ampliado`} className="max-h-[70vh] w-full rounded-xl border-2 border-borda bg-white object-contain" />
            <a href={`/api/chamados/anexo/${anexos[aberto].id}`} target="_blank" rel="noopener noreferrer" className="link-forte self-start text-sm">Abrir em tamanho real</a>
          </div>
        )}
      </Modal>
    </>
  );
}

export function FormResposta({ id, statusAtual }: { id: string; statusAtual: string }) {
  const [texto, setTexto] = useState("");
  const [depois, setDepois] = useState(statusAtual === "RESOLVIDO" ? "RESOLVIDO" : "RESPONDIDO");
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  return (
    <form
      className="cartao flex flex-col gap-3 !rounded-3xl"
      onSubmit={(e) => {
        e.preventDefault();
        if (!texto.trim()) return setErro("Escreva a resposta antes de enviar.");
        setErro("");
        iniciar(async () => {
          try {
            await responder(id, texto, depois);
            setTexto("");
          } catch (err) {
            setErro(err instanceof Error ? err.message : "Não foi possível enviar.");
          }
        });
      }}
    >
      <label htmlFor="resposta" className="text-[15px] font-semibold">Responder ao cliente</label>
      <textarea id="resposta" className="campo !h-auto min-h-28" rows={5} maxLength={MAX_TEXTO_CHAMADO} value={texto} onChange={(e) => setTexto(e.target.value)} disabled={pendente} placeholder="A resposta aparece para a pessoa no app da loja." />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-suave">
          Depois de enviar, marcar como
          <select className="campo !min-h-10 w-auto !py-1 text-[15px] font-semibold text-espresso" value={depois} onChange={(e) => setDepois(e.target.value)} disabled={pendente}>
            {STATUS_CHAMADO.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
          </select>
        </label>
        <button className="btn-cta" disabled={pendente}>{pendente ? "Enviando..." : "Enviar resposta"}</button>
      </div>
      {erro && <p role="alert" className="text-sm font-semibold text-alerta">{erro}</p>}
      <p className="text-[13px] text-suave">A resposta chega ao app da loja em até alguns segundos.</p>
    </form>
  );
}

export function MudarStatus({ id, status }: { id: string; status: string }) {
  const [valor, setValor] = useState(status);
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  return (
    <div className="flex flex-col gap-1">
      <select
        aria-label="Status do chamado"
        className="campo !min-h-10 w-auto !py-1 font-semibold"
        value={valor}
        disabled={pendente}
        onChange={(e) => {
          const novo = e.target.value;
          const antes = valor;
          setValor(novo);
          setErro("");
          iniciar(async () => {
            try {
              await alterarStatusDoChamado(id, novo);
            } catch {
              setValor(antes);
              setErro("Não foi possível mudar o status.");
            }
          });
        }}
      >
        {STATUS_CHAMADO.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
      </select>
      {erro && <p role="alert" className="text-sm font-semibold text-alerta">{erro}</p>}
    </div>
  );
}
