import { exigirSessao } from "@/lib/sessao";
import { Menu } from "@/components/menu";
import { Sair } from "@/components/sair";

export const dynamic = "force-dynamic";

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const sessao = await exigirSessao();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col gap-6 bg-espresso p-4 md:w-60 md:p-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-horizontal-escuro.svg" alt="Panduno" className="h-9 self-start" />
        <Menu gestor={sessao.role !== "SUPPORT"} dono={sessao.role === "OWNER"} />
        <div className="mt-auto border-t border-marfim/15 pt-4 text-xs text-marfim/80">
          <p className="truncate font-medium">{sessao.name}</p>
          <p className="mb-2 truncate text-marfim/60">{sessao.email} · {sessao.role.toLowerCase()}</p>
          <Sair />
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-5 md:p-8">{children}</main>
    </div>
  );
}
