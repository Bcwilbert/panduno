"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconeAssinaturas, IconeChamados, IconeClientes, IconeConfig, IconeLeads, IconePainel, IconePlanos } from "@/components/icones";

type Item = { href: string; rotulo: string; icone: React.ReactNode; badge?: number };

export type ItemMenu = "painel" | "leads" | "clientes" | "planos" | "assinaturas" | "chamados" | "config";

const ICONES: Record<ItemMenu, { href: string; rotulo: string; icone: React.ReactNode }> = {
  painel: { href: "/", rotulo: "Painel", icone: <IconePainel /> },
  leads: { href: "/leads", rotulo: "Leads", icone: <IconeLeads /> },
  clientes: { href: "/clientes", rotulo: "Clientes", icone: <IconeClientes /> },
  planos: { href: "/planos", rotulo: "Planos", icone: <IconePlanos /> },
  assinaturas: { href: "/assinaturas", rotulo: "Assinaturas", icone: <IconeAssinaturas /> },
  chamados: { href: "/chamados", rotulo: "Chamados", icone: <IconeChamados /> },
  config: { href: "/configuracoes", rotulo: "Configurações", icone: <IconeConfig /> },
};

function Link1({ item, path }: { item: Item; path: string }) {
  const ativo = item.href === "/" ? path === "/" : path.startsWith(item.href);
  return (
    <Link
      href={item.href}
      aria-current={ativo ? "page" : undefined}
      className={`flex h-12 items-center gap-3 rounded-xl px-3.5 transition ${
        ativo ? "bg-marfim font-semibold text-espresso" : "font-medium text-marfim hover:bg-marfim/10"
      }`}
    >
      {item.icone}
      <span className="flex-1">{item.rotulo}</span>
      {item.badge ? (
        <span className="flex h-6 min-w-[26px] items-center justify-center rounded-xl bg-mel px-[7px] text-[13px] font-bold text-espresso">
          {item.badge}
        </span>
      ) : null}
    </Link>
  );
}

// `itens` já vem filtrado pelo servidor conforme o perfil; `config` fica fixo no rodapé.
export function Menu({ itens, leadsNovos, chamadosNaoLidos }: { itens: ItemMenu[]; leadsNovos: number; chamadosNaoLidos: number }) {
  const path = usePathname() ?? "";
  const principais = itens.filter((i) => i !== "config").map((i) => ({ ...ICONES[i], badge: i === "leads" ? leadsNovos : i === "chamados" ? chamadosNaoLidos : undefined }));
  const config = itens.includes("config") ? ICONES.config : null;
  return (
    <>
      <nav aria-label="Menu principal" className="flex flex-col gap-1">
        {principais.map((i) => <Link1 key={i.href} item={i} path={path} />)}
      </nav>
      <div className="flex-1" />
      {config && (
        <div className="border-t-2 border-[#624637] pt-4">
          <Link1 item={config} path={path} />
        </div>
      )}
    </>
  );
}
