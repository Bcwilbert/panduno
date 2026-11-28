"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconeAgenda, IconeAssinatura, IconeEquipamentos, IconeHoje, IconeModelos, IconePessoas, IconePlanos, IconeRevisao, IconeSetores } from "@/components/icones";
import type { ItemMenu } from "@/lib/permissoes";

const ITENS: Record<ItemMenu, { href: string; rotulo: string; icone: React.ReactNode }> = {
  hoje: { href: "/", rotulo: "Hoje", icone: <IconeHoje /> },
  revisao: { href: "/revisao", rotulo: "Revisão", icone: <IconeRevisao /> },
  planos: { href: "/planos", rotulo: "Planos de ação", icone: <IconePlanos /> },
  modelos: { href: "/modelos", rotulo: "Modelos de checklist", icone: <IconeModelos /> },
  agenda: { href: "/agenda", rotulo: "Agenda", icone: <IconeAgenda /> },
  setores: { href: "/setores", rotulo: "Setores", icone: <IconeSetores /> },
  pessoas: { href: "/pessoas", rotulo: "Pessoas", icone: <IconePessoas /> },
  equipamentos: { href: "/equipamentos", rotulo: "Equipamentos", icone: <IconeEquipamentos /> },
  assinatura: { href: "/assinatura", rotulo: "Minha assinatura", icone: <IconeAssinatura /> },
};

// Ordem das telas de referência, não a de menuPara. `itens` já vem filtrado pelo servidor conforme o papel:
// aqui só se esconde o que a pessoa não pode abrir. A barreira de verdade fica em cada página e ação.
const ORDEM: ItemMenu[] = ["hoje", "revisao", "planos", "modelos", "agenda", "setores", "pessoas", "equipamentos", "assinatura"];

export function NavLoja({ itens, variante }: { itens: ItemMenu[]; variante: "lateral" | "inferior" }) {
  const path = usePathname();
  const visiveis = ORDEM.filter((i) => itens.includes(i));
  const ativo = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));

  if (variante === "lateral") {
    return (
      <nav aria-label="Menu da loja" className="flex flex-col gap-1">
        {visiveis.map((i) => {
          const item = ITENS[i];
          const on = ativo(item.href);
          return (
            <Link
              key={i}
              href={item.href}
              aria-current={on ? "page" : undefined}
              className={`flex min-h-12 items-center gap-3 rounded-xl px-3 transition ${on ? "bg-rosa font-bold text-rosa-texto" : "font-semibold text-menu hover:bg-linha/60"}`}
            >
              {item.icone}
              {item.rotulo}
            </Link>
          );
        })}
      </nav>
    );
  }
  return (
    <nav aria-label="Menu da loja" className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-borda bg-white lg:hidden">
      <div className="mx-auto grid max-w-[640px] px-2 pb-2.5 pt-1.5" style={{ gridTemplateColumns: `repeat(${visiveis.length}, minmax(0, 1fr))` }}>
        {visiveis.map((i) => {
          const item = ITENS[i];
          const on = ativo(item.href);
          return (
            <Link
              key={i}
              href={item.href}
              aria-current={on ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[13px] ${on ? "font-bold text-terracota-escuro" : "font-semibold text-suave"}`}
            >
              <span className={`rounded-[14px] px-4 py-[3px] ${on ? "bg-rosa" : ""}`}>{item.icone}</span>
              {item.rotulo}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
