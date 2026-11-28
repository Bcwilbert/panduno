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

// `itens` já vem filtrado pelo servidor conforme o papel. No celular os itens quebram em linhas, sem esconder nenhum.
export function Menu({ itens }: { itens: ItemMenu[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Menu principal" className="flex flex-wrap gap-1 md:flex-col md:flex-nowrap">
      {itens.map((i) => {
        const item = ITENS[i];
        const ativo = item.href === "/" ? path === "/" : path.startsWith(item.href);
        return (
          <Link
            key={i}
            href={item.href}
            aria-current={ativo ? "page" : undefined}
            className={`flex h-11 shrink-0 items-center gap-2 rounded-xl px-3 md:h-12 md:gap-3 md:px-3.5 transition ${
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
