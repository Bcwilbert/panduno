"use client";

// Progresso por assuntos (onboarding-ia, ticket 06): passos no computador; no celular, um botão com a barra de cinco
// segmentos que abre a folha "Assuntos da conversa".
import { useState } from "react";
import type { ProgressoAssunto } from "@/lib/onboarding/dossie";
import { Dialogo } from "@/components/dialogo";
import { IconeCheck, IconeSetaBaixo } from "@/components/icones";

function Lista({ itens }: { itens: ProgressoAssunto[] }) {
  return (
    <ol className="flex flex-col gap-2 lg:flex-row lg:flex-wrap">
      {itens.map((a) => (
        <li
          key={a.id}
          aria-current={a.estado === "atual" ? "step" : undefined}
          className={`inline-flex h-9 items-center gap-1.5 rounded-full border-2 px-3.5 text-[14px] font-semibold ${
            a.estado === "feito" ? "border-transparent bg-salvia-claro text-salvia-escuro" : a.estado === "atual" ? "border-espresso bg-white" : "border-borda bg-white text-suave"
          }`}
        >
          {a.estado === "feito" && <IconeCheck tamanho={16} />}
          {a.nome}
          <span className="sr-only">{a.estado === "feito" ? " (entendido)" : a.estado === "atual" ? " (agora)" : " (depois)"}</span>
        </li>
      ))}
    </ol>
  );
}

export function ProgressoDaConversa({ itens }: { itens: ProgressoAssunto[] }) {
  const [aberto, setAberto] = useState(false);
  const feitos = itens.filter((a) => a.estado === "feito").length;
  const atual = Math.min(itens.length, feitos + 1);
  return (
    <nav aria-label="Assuntos da conversa" className="mx-auto w-full max-w-[720px] px-5 pt-4">
      <div className="hidden lg:block"><Lista itens={itens} /></div>
      <button type="button" className="flex h-11 w-full items-center gap-3 lg:hidden" aria-haspopup="dialog" onClick={() => setAberto(true)}>
        <span className="flex-none text-[14px] font-semibold">{atual} de {itens.length} assuntos</span>
        <span className="flex flex-1 gap-1" aria-hidden="true">
          {itens.map((a) => (
            <span key={a.id} className={`h-1.5 flex-1 rounded-full ${a.estado === "feito" ? "bg-folha" : a.estado === "atual" ? "bg-espresso" : "bg-linha"}`} />
          ))}
        </span>
        <IconeSetaBaixo className="flex-none text-suave" />
      </button>
      <Dialogo aberto={aberto} aoFechar={() => setAberto(false)} titulo="Assuntos da conversa" folha>
        <Lista itens={itens} />
      </Dialogo>
    </nav>
  );
}
