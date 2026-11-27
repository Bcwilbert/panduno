"use client";

import { useEffect, useRef } from "react";

// <dialog> nativo: foco preso, Esc fecha e o fundo escurece sem biblioteca. O conteúdo só existe enquanto
// está aberto, então formulário e resultado voltam zerados na próxima abertura.
export function Modal({ aberto, onFechar, titulo, children }: { aberto: boolean; onFechar: () => void; titulo: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-titulo"
      onClose={onFechar}
      onClick={(e) => {
        if (e.target === ref.current) onFechar();
      }}
      className="m-auto w-[min(520px,calc(100%-32px))] rounded-3xl border-2 border-borda bg-white p-0 text-espresso backdrop:bg-espresso/50"
    >
      {aberto && (
        <div className="flex flex-col gap-4 p-6">
          <h2 id="modal-titulo" className="text-[22px]">{titulo}</h2>
          {children}
        </div>
      )}
    </dialog>
  );
}
