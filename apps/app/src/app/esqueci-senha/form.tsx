"use client";

import { useActionState } from "react";
import type { Estado } from "@/lib/acao";
import { pedirRedefinicao } from "./actions";

export function FormEsqueci() {
  const [estado, enviar, pendente] = useActionState(pedirRedefinicao, {} as Estado);
  if (estado.ok) {
    return <p role="status" className="rounded-xl bg-salvia-claro p-4 text-[15px] font-semibold text-salvia-escuro">{estado.aviso}</p>;
  }
  return (
    <form action={enviar} className="flex flex-col gap-[18px]">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="esqueci-email" className="rotulo">E-mail</label>
        <input id="esqueci-email" name="email" type="email" autoComplete="email" placeholder="voce@exemplo.com" required className="campo" />
      </div>
      {estado.erro && <p role="alert" className="text-[15px] font-semibold text-alerta">{estado.erro}</p>}
      <button className="btn-cta btn-cta-lg" disabled={pendente}>{pendente ? "Enviando..." : "Enviar link"}</button>
    </form>
  );
}
