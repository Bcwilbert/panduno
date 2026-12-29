"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";

// No celular o menu fica recolhido, para a página aparecer na primeira tela. Do tablet para cima, sempre aberto.
export function MenuCelular({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  // Guarda a página em que foi aberto: ao navegar, fecha sozinho.
  const [abertoEm, setAbertoEm] = useState<string | null>(null);
  const aberto = abertoEm === path;
  return (
    <>
      <button
        type="button"
        aria-expanded={aberto}
        aria-controls="menu-painel"
        onClick={() => setAbertoEm(aberto ? null : path)}
        className="absolute right-4 top-5 h-[52px] rounded-xl border-2 border-marfim px-5 font-semibold text-marfim outline-none focus-visible:ring-2 focus-visible:ring-mel md:hidden"
      >
        {aberto ? "Fechar" : "Menu"}
      </button>
      <div id="menu-painel" className={`${aberto ? "flex" : "hidden"} flex-1 flex-col gap-6 md:flex`}>{children}</div>
    </>
  );
}
