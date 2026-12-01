"use client";

import Link from "next/link";
import { IconeAlerta } from "@/components/icones";

// A3, erro: o retrato está guardado; dá para tentar de novo ou ir aos módulos.
export default function ErroDoResultado({ reset }: { reset: () => void }) {
  return (
    <div className="bb-tela flex items-center justify-center px-5">
      <main className="flex w-full max-w-[440px] flex-col gap-4 py-10">
        <div role="alert" className="bb-aviso bb-aviso-erro"><IconeAlerta /><span>Não consegui montar o resultado agora. O retrato da sua loja está guardado.</span></div>
        <button type="button" className="bb-btn bb-btn-principal" onClick={reset}>Tentar de novo</button>
        <Link href="/checklists" className="bb-btn bb-btn-terciario">Ir para os checklists</Link>
      </main>
    </div>
  );
}
