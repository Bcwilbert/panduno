"use client";

import { useState } from "react";
import { IconeCopiar, IconeCheck } from "@/components/icones";

export function CaixaLink({ link }: { link: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="flex items-stretch gap-2">
      <input readOnly value={link} aria-label="Link do convite" onFocus={(e) => e.currentTarget.select()} className="campo font-mono !text-[13px]" />
      <button
        type="button"
        className="btn-sec shrink-0"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            setCopiado(true);
            setTimeout(() => setCopiado(false), 2500);
          } catch {
            /* sem permissão de área de transferência: o campo já vem selecionável */
          }
        }}
      >
        {copiado ? <><IconeCheck />Copiado</> : <><IconeCopiar />Copiar</>}
      </button>
    </div>
  );
}
