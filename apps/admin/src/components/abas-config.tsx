"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function AbasConfig({ abas }: { abas: { href: string; rotulo: string }[] }) {
  const path = usePathname() ?? "";
  return (
    <nav aria-label="Seções de configurações" className="flex flex-wrap gap-x-2 gap-y-1 border-b-2 border-borda">
      {abas.map((a) => {
        const ativa = path.startsWith(a.href);
        return (
          <Link
            key={a.href}
            href={a.href}
            aria-current={ativa ? "page" : undefined}
            className={`-mb-0.5 flex h-12 items-center border-b-4 px-4 ${ativa ? "border-terracota-escuro font-semibold" : "border-transparent font-medium text-suave hover:text-espresso"}`}
          >
            {a.rotulo}
          </Link>
        );
      })}
    </nav>
  );
}
