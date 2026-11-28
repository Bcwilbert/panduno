"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { IconeAgenda, IconeAssinatura, IconeChamados, IconeEquipamentos, IconeHoje, IconeMaisMenu, IconeModelos, IconePessoas, IconePlanos, IconeRevisao, IconeSetores } from "@/components/icones";
import { FolhaConta } from "@/components/menu-conta";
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

// Menu lateral em grupos (Turno, Montagem, Loja). `itens` já vem filtrado pelo servidor conforme a permissão: aqui só
// se esconde o que a pessoa não pode abrir. A barreira de verdade fica em cada página e ação.
const GRUPOS: { rotulo: string; itens: ItemMenu[] }[] = [
  { rotulo: "Turno", itens: ["hoje", "revisao", "planos"] },
  { rotulo: "Montagem", itens: ["modelos", "agenda"] },
  { rotulo: "Loja", itens: ["setores", "pessoas", "equipamentos"] },
];

export type Contadores = Partial<Record<ItemMenu, number>>;

const ativoEm = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));

function Contador({ n, className = "", unidade }: { n: number | undefined; className?: string; unidade?: string }) {
  if (!n) return null;
  return <span aria-label={unidade ? `${n} ${unidade}${n === 1 ? "" : "s"}` : `${n} pendente${n === 1 ? "" : "s"}`} className={`flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-terracota-escuro px-1.5 text-[12px] font-bold text-white ${className}`}>{n}</span>;
}

export function NavLoja({ itens, contadores = {}, variante }: { itens: ItemMenu[]; contadores?: Contadores; variante: "lateral" }) {
  const path = usePathname();
  void variante;
  const link = (i: ItemMenu) => {
    const item = ITENS[i];
    const on = ativoEm(path, item.href);
    return (
      <Link key={i} href={item.href} aria-current={on ? "page" : undefined} className={`flex min-h-12 items-center gap-3 rounded-xl px-3 transition ${on ? "bg-rosa font-bold text-rosa-texto" : "font-semibold text-menu hover:bg-linha/60"}`}>
        {item.icone}
        <span className="flex-1">{item.rotulo}</span>
        <Contador n={contadores[i]} />
      </Link>
    );
  };
  const grupos = GRUPOS.map((g) => ({ ...g, itens: g.itens.filter((i) => itens.includes(i)) })).filter((g) => g.itens.length > 0);
  const soltos = itens.filter((i) => !GRUPOS.some((g) => g.itens.includes(i)) && i !== "assinatura");
  return (
    <nav aria-label="Menu da loja" className="flex flex-col gap-1">
      {grupos.map((g, n) => (
        <div key={g.rotulo} className={`flex flex-col gap-1 ${n > 0 ? "mt-2" : ""}`}>
          <span className="px-3 pb-0.5 pt-1 text-[13px] font-semibold text-suave">{g.rotulo}</span>
          {g.itens.map(link)}
        </div>
      ))}
      {soltos.map(link)}
    </nav>
  );
}

export function NavAssinatura() {
  const path = usePathname();
  const on = ativoEm(path, "/assinatura");
  return (
    <Link href="/assinatura" aria-current={on ? "page" : undefined} className={`flex min-h-12 items-center gap-3 rounded-xl px-3 transition ${on ? "bg-rosa font-bold text-rosa-texto" : "font-semibold text-menu hover:bg-linha/60"}`}>
      {ITENS.assinatura.icone}Minha assinatura
    </Link>
  );
}

export function NavChamados({ naoLidos }: { naoLidos: number }) {
  const path = usePathname();
  const on = ativoEm(path, "/chamados");
  return (
    <Link href="/chamados" aria-current={on ? "page" : undefined} className={`flex min-h-12 items-center gap-3 rounded-xl px-3 transition ${on ? "bg-rosa font-bold text-rosa-texto" : "font-semibold text-menu hover:bg-linha/60"}`}>
      <IconeChamados />
      <span className="flex-1">Chamados de suporte</span>
      <Contador n={naoLidos} unidade="resposta nova" />
    </Link>
  );
}

// Barra de baixo (celular): Hoje, Revisão (se tiver), Planos e "Mais". O resto da gestão vai para a folha do "Mais".
export function BarraInferior({ itens, contadores = {}, conta }: { itens: ItemMenu[]; contadores?: Contadores; conta: Omit<React.ComponentProps<typeof FolhaConta>, "aberto" | "aoFechar"> }) {
  const path = usePathname();
  const [mais, setMais] = useState(false);
  const barra = (["hoje", "revisao", "planos"] as ItemMenu[]).filter((i) => itens.includes(i));
  const resto = itens.filter((i) => !barra.includes(i) && i !== "assinatura");
  const extras = resto.map((i) => ({ href: ITENS[i].href, rotulo: ITENS[i].rotulo, icone: ITENS[i].icone }));
  const celula = "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[13px]";
  return (
    <>
      <nav aria-label="Menu da loja" className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-borda bg-white lg:hidden">
        <div className="mx-auto grid max-w-[640px] px-2 pb-2.5 pt-1.5" style={{ gridTemplateColumns: `repeat(${barra.length + 1}, minmax(0, 1fr))` }}>
          {barra.map((i) => {
            const item = ITENS[i];
            const on = ativoEm(path, item.href);
            return (
              <Link key={i} href={item.href} aria-current={on ? "page" : undefined} className={`${celula} ${on ? "font-bold text-terracota-escuro" : "font-semibold text-suave"}`}>
                <span className={`relative rounded-[14px] px-4 py-[3px] ${on ? "bg-rosa" : ""}`}>
                  {item.icone}
                  <Contador n={contadores[i]} className="absolute -right-1 -top-1.5 !h-[18px] !min-w-[18px] !px-1 !text-[11px]" />
                </span>
                {i === "planos" ? "Planos" : item.rotulo}
              </Link>
            );
          })}
          <button type="button" onClick={() => setMais(true)} aria-haspopup="dialog" className={`${celula} font-semibold text-suave`}>
            <span className="rounded-[14px] px-4 py-[3px]"><IconeMaisMenu /></span>
            Mais
          </button>
        </div>
      </nav>
      <FolhaConta {...conta} extras={extras} aberto={mais} aoFechar={() => setMais(false)} />
    </>
  );
}
