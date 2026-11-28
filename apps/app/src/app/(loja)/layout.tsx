import Link from "next/link";
import { exigirLoja } from "@/lib/loja";
import { lojasDaPessoa } from "@/lib/contexto";
import { menuPara, ROTULO_PAPEL } from "@/lib/permissoes";
import { Menu } from "@/components/menu";
import { Sair } from "@/components/sair";
import { Avatar } from "@/components/avatar";

export const dynamic = "force-dynamic";

export default async function LojaLayout({ children }: { children: React.ReactNode }) {
  const ctx = await exigirLoja();
  const varias = (await lojasDaPessoa(ctx.ator.identityId)).length > 1;
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="shrink-0 bg-espresso text-marfim md:w-[250px]">
        <div className="flex flex-col gap-4 px-4 py-4 md:sticky md:top-0 md:h-screen md:gap-6 md:py-5">
          <div className="flex items-center justify-between gap-3 md:flex-col md:items-start md:gap-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-horizontal-escuro.svg" alt="Panduno" className="h-10 self-start md:h-[52px]" />
            <div className="min-w-0 text-right md:text-left">
              <p className="truncate text-[15px] font-semibold">{ctx.nomeLoja}</p>
              {varias && <Link href="/lojas" className="text-[13px] underline underline-offset-2 hover:text-white">Trocar de loja</Link>}
            </div>
          </div>
          <Menu itens={menuPara(ctx.ator)} />
          <div className="hidden flex-1 md:block" />
          <div className="flex items-center gap-3 md:flex-col md:items-stretch md:gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-3 md:px-3.5">
              <Avatar nome={ctx.nomeUsuario} tamanho={38} />
              <div className="flex min-w-0 flex-col leading-tight">
                <span className="truncate text-[15px] font-semibold">{ctx.nomeUsuario}</span>
                <span className="text-[13px]">{ROTULO_PAPEL[ctx.papel]}{ctx.ator.revisor ? " · Revisor" : ""}</span>
              </div>
            </div>
            <Sair />
          </div>
        </div>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col gap-6 px-5 py-8 md:px-10 md:pb-12">{children}</main>
    </div>
  );
}
