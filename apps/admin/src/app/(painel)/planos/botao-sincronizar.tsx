"use client";

import { useTransition } from "react";
import { ressincronizar } from "./actions";

export function BotaoSincronizar({ id }: { id: string }) {
  const [pendente, iniciar] = useTransition();
  return (
    <button
      className="btn-sec !h-9 !px-3 !text-[13px]"
      disabled={pendente}
      onClick={() => iniciar(async () => { const r = await ressincronizar(id); if (!r.ok) alert(r.erro); })}
    >
      {pendente ? "Sincronizando..." : "Sincronizar"}
    </button>
  );
}
