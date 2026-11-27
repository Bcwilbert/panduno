"use client";

import { useState, useTransition } from "react";
import { STATUS_LEAD } from "@/lib/leads";
import { alterarStatus, salvarNotas } from "./actions";

export function SeletorStatus({ id, status }: { id: string; status: string }) {
  const [pendente, iniciar] = useTransition();
  const [valor, setValor] = useState(status);
  return (
    <select
      aria-label="Status do lead"
      className="campo w-auto py-1"
      value={valor}
      disabled={pendente}
      onChange={(e) => {
        const novo = e.target.value;
        const anterior = valor;
        setValor(novo);
        iniciar(async () => {
          try {
            await alterarStatus(id, novo);
          } catch {
            setValor(anterior);
          }
        });
      }}
    >
      {STATUS_LEAD.map((s) => (
        <option key={s.valor} value={s.valor}>{s.rotulo}</option>
      ))}
    </select>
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
          className="btn-sec self-start py-1 text-xs"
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
