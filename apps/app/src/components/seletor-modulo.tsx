"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Dialogo } from "@/components/dialogo";
import { IconeCheck, IconeInicio, IconeSetaBaixo } from "@/components/icones";
import { IconeModulo } from "@/components/modulos";
import { moduloDaRota, type ModuloChave } from "@/lib/modulos";

export type ModuloDoSeletor = { chave: ModuloChave; nome: string; inicio: string };

// "Módulo: Checklists" no topo do menu (computador) e numa linha abaixo do cabeçalho (celular). Abre a lista dos módulos
// que a pessoa pode usar mais o Início. Quem tem um módulo só e é colaborador não recebe este componente.
export function SeletorModulo({ modulos, variante }: { modulos: ModuloDoSeletor[]; variante: "lateral" | "topo" }) {
  const path = usePathname();
  const [aberto, setAberto] = useState(false);
  const atual = moduloDaRota(path)?.chave ?? null;
  const nomeAtual = modulos.find((m) => m.chave === atual)?.nome ?? "Início";
  const linha = (on: boolean) => `flex min-h-14 items-center gap-3 rounded-2xl border-2 px-4 font-semibold transition ${on ? "border-espresso bg-white" : "border-borda bg-white hover:border-espresso"}`;
  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-haspopup="dialog"
        aria-label={`Módulo: ${nomeAtual}. Trocar de módulo`}
        className={
          variante === "lateral"
            ? "flex min-h-12 w-full items-center gap-2.5 rounded-xl border-2 border-borda bg-white px-3 text-left transition hover:border-espresso"
            : "flex min-h-11 items-center gap-2 self-start rounded-full border-2 border-borda bg-white px-4 text-[15px] transition hover:border-espresso"
        }
      >
        <span className="text-suave">Módulo:</span>
        <span className="flex-1 font-bold lg:flex-none">{nomeAtual}</span>
        <IconeSetaBaixo />
      </button>
      <Dialogo aberto={aberto} aoFechar={() => setAberto(false)} titulo="Escolha o módulo" folha>
        <nav aria-label="Módulos" className="flex flex-col gap-2">
          <Link href="/" onClick={() => setAberto(false)} aria-current={atual === null ? "page" : undefined} className={linha(atual === null)}>
            <IconeInicio />
            <span className="flex-1">Início</span>
            {atual === null && <IconeCheck />}
          </Link>
          {modulos.map((m) => (
            <Link key={m.chave} href={m.inicio} onClick={() => setAberto(false)} aria-current={atual === m.chave ? "page" : undefined} className={linha(atual === m.chave)}>
              <IconeModulo chave={m.chave} tamanho={22} />
              <span className="flex-1">{m.nome}</span>
              {atual === m.chave && <IconeCheck />}
            </Link>
          ))}
        </nav>
      </Dialogo>
    </>
  );
}
