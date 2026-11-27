"use client";

import { useState, useTransition } from "react";
import { STATUS_LEAD } from "@/lib/leads";
import { alterarStatus, salvarDemo, salvarNotas } from "./actions";

// Status e data da demonstração andam juntos: a data só aparece (e só vale) em "Demonstração marcada".
export function StatusEDemo({ id, status, demoEm }: { id: string; status: string; demoEm: string }) {
  const [pendente, iniciar] = useTransition();
  const [valor, setValor] = useState(status);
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
              await salvarNotas(id, texto);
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
