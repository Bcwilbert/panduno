"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITENS = [
  { href: "/", rotulo: "Painel" },
  { href: "/leads", rotulo: "Leads" },
  { href: "/clientes", rotulo: "Clientes" },
  { href: "/assinaturas", rotulo: "Assinaturas" },
  { href: "/planos", rotulo: "Planos", gestor: true },
  { href: "/usuarios", rotulo: "Usuários", gestor: true },
  { href: "/configuracoes/pagamentos", rotulo: "Pagamentos", dono: true },
];

export function Menu({ gestor, dono }: { gestor: boolean; dono: boolean }) {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1">
      {ITENS.filter((i) => (!i.gestor || gestor) && (!i.dono || dono)).map((i) => {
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
          </Link>
        );
      })}
    </nav>
  );
}
