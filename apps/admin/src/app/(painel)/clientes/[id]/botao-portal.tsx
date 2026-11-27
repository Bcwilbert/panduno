"use client";

import { useState, useTransition } from "react";
import { gerarLinkPortal } from "./actions";

export function BotaoPortal({ clientId }: { clientId: string }) {
  const [pendente, iniciar] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; texto: string; url?: string } | null>(null);
  return (
    <div className="space-y-2">
      <button
        className="btn"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            const r = await gerarLinkPortal(clientId);
            if (!r.ok) return setMsg({ ok: false, texto: r.erro });
            let copiado = false;
            try {
              await navigator.clipboard.writeText(r.url);
              copiado = true;
            } catch {}
            window.open(r.url, "_blank", "noopener");
            setMsg({ ok: true, texto: copiado ? "Link copiado e aberto em outra aba. Ele expira em poucos minutos." : "Link aberto em outra aba. Ele expira em poucos minutos.", url: r.url });
          })
        }
      >
        {pendente ? "Gerando..." : "Abrir portal do cliente"}
      </button>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-espresso/80" : "text-terracota"}`}>{msg.texto}</p>}
    </div>
  );
}
