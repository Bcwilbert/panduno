"use client";

import { createContext, Fragment, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { IconeFechar } from "@/components/icones";

// Diálogo sobre o <dialog> nativo: o navegador cuida do foco preso, do ESC e do fundo inerte.
const FechaCtx = createContext<(() => void) | null>(null);
export const useFecharDialogo = () => useContext(FechaCtx);

export function Dialogo({
  aberto,
  aoFechar,
  titulo,
  folha = false,
  children,
}: {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  // Folha: no celular sobe do rodapé (menu da conta). No computador vira diálogo centralizado.
  folha?: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
    document.body.style.overflow = aberto ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [aberto]);
  const tituloId = useId();
  return (
    <dialog
      ref={ref}
      aria-labelledby={tituloId}
      onClose={aoFechar}
      onClick={(e) => {
        if (e.target === ref.current) aoFechar();
      }}
      className={`w-full max-w-[480px] bg-creme p-0 text-espresso shadow-2xl ${
        folha ? "m-0 mt-auto max-h-[90dvh] max-w-none rounded-t-3xl lg:m-auto lg:max-w-[420px] lg:rounded-3xl" : "m-auto max-h-[90dvh] rounded-3xl"
      }`}
    >
      <div className="flex max-h-[90dvh] flex-col overflow-y-auto p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id={tituloId} className="text-[22px] leading-tight">{titulo}</h2>
          <button type="button" onClick={aoFechar} aria-label="Fechar" className="-mr-2 -mt-2 flex h-11 w-11 flex-none items-center justify-center rounded-xl text-suave hover:bg-linha/60">
            <IconeFechar />
          </button>
        </div>
        <FechaCtx.Provider value={aoFechar}>{aberto && children}</FechaCtx.Provider>
      </div>
    </dialog>
  );
}

// Botão + diálogo. Os filhos montam de novo a cada abertura: formulário limpo e sem mensagem velha.
export function DialogoComBotao({
  rotuloBotao,
  titulo,
  className,
  icone,
  rotuloAria,
  children,
}: {
  rotuloBotao: React.ReactNode;
  titulo: string;
  className: string;
  icone?: React.ReactNode;
  rotuloAria?: string;
  children: React.ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const [vez, setVez] = useState(0);
  const fechar = useCallback(() => setAberto(false), []);
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={rotuloAria}
        aria-haspopup="dialog"
        onClick={() => {
          setVez((v) => v + 1);
          setAberto(true);
        }}
      >
        {icone}
        {rotuloBotao}
      </button>
      <Dialogo aberto={aberto} aoFechar={fechar} titulo={titulo}>
        <Fragment key={vez}>{children}</Fragment>
      </Dialogo>
    </>
  );
}
