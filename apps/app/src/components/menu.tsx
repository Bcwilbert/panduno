"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconeAssinatura, IconeEquipamentos, IconeHoje, IconePessoas, IconeSetores } from "@/components/icones";
import type { ItemMenu } from "@/lib/permissoes";

const ITENS: Record<ItemMenu, { href: string; rotulo: string; icone: React.ReactNode }> = {
  hoje: { href: "/", rotulo: "Hoje", icone: <IconeHoje /> },
  pessoas: { href: "/pessoas", rotulo: "Pessoas", icone: <IconePessoas /> },
  setores: { href: "/setores", rotulo: "Setores", icone: <IconeSetores /> },
  equipamentos: { href: "/equipamentos", rotulo: "Equipamentos", icone: <IconeEquipamentos /> },
  assinatura: { href: "/assinatura", rotulo: "Minha assinatura", icone: <IconeAssinatura /> },
};

// `itens` já vem filtrado pelo servidor conforme o papel. No celular vira uma faixa rolável.
export function Menu({ itens }: { itens: ItemMenu[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Menu principal" className="-mx-1 flex gap-1 overflow-x-auto px-1 md:mx-0 md:flex-col md:overflow-visible md:px-0">
      {itens.map((i) => {
        const item = ITENS[i];
        const ativo = item.href === "/" ? path === "/" : path.startsWith(item.href);
        return (
          <Link
            key={i}
            href={item.href}
            aria-current={ativo ? "page" : undefined}
            className={`flex h-12 shrink-0 items-center gap-3 rounded-xl px-3.5 transition ${
              ativo ? "bg-marfim font-semibold text-espresso" : "font-medium text-marfim hover:bg-marfim/10"
            }`}
          >
            {item.icone}
            <span>{item.rotulo}</span>
          </Link>
        );
      })}
    </nav>
  );
}
