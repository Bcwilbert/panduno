"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITENS = [
  { href: "/", rotulo: "Painel" },
  { href: "/leads", rotulo: "Leads" },
  { href: "/clientes", rotulo: "Clientes", breve: true },
  { href: "/planos", rotulo: "Planos", breve: true },
  { href: "/assinaturas", rotulo: "Assinaturas", breve: true },
  { href: "/usuarios", rotulo: "Usuários", gestor: true },
];

export function Menu({ gestor }: { gestor: boolean }) {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1">
      {ITENS.filter((i) => !i.gestor || gestor).map((i) => {
        const ativo = i.href === "/" ? path === "/" : path.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm transition ${
              ativo ? "bg-marfim/15 text-marfim" : "text-marfim/70 hover:bg-marfim/10 hover:text-marfim"
            }`}
          >
            {i.rotulo}
            {i.breve && <span className="rounded bg-mel/90 px-1.5 text-[10px] font-semibold text-espresso">em breve</span>}
          </Link>
        );
      })}
    </nav>
  );
}
