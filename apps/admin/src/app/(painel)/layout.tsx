import { exigirSessao } from "@/lib/sessao";
import { prisma } from "@/lib/db";
import { podeVer } from "@/lib/permissoes";
import { ROTULO_ROLE } from "@/lib/permissoes";
import { Menu, type ItemMenu } from "@/components/menu";
import { MenuCelular } from "@/components/menu-celular";
import { Sair } from "@/components/sair";
import { Avatar } from "@/components/avatar";

export const dynamic = "force-dynamic";

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const sessao = await exigirSessao();
  const r = sessao.role;
  const itens: ItemMenu[] = ["painel"];
  if (podeVer(r, "leads")) itens.push("leads");
  if (podeVer(r, "clientes")) itens.push("clientes");
  if (podeVer(r, "planos")) itens.push("planos");
  if (podeVer(r, "assinaturas")) itens.push("assinaturas");
  if (podeVer(r, "chamados")) itens.push("chamados");
  if (podeVer(r, "usuarios") || podeVer(r, "pagamentos")) itens.push("config");
  const [leadsNovos, chamadosNaoLidos] = await Promise.all([
    podeVer(r, "leads") ? prisma.lead.count({ where: { status: "NOVO" } }) : 0,
    podeVer(r, "chamados") ? prisma.supportTicket.count({ where: { lidoPelaEquipeEm: null } }) : 0,
  ]);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="relative shrink-0 bg-espresso text-marfim md:w-[240px]">
        <div className="flex flex-col gap-6 px-4 py-5 md:sticky md:top-0 md:h-screen">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-horizontal-escuro.svg" alt="Panduno" className="h-[52px] self-start" />
        <MenuCelular>
        <Menu itens={itens} leadsNovos={leadsNovos} chamadosNaoLidos={chamadosNaoLidos} />
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3 px-3.5">
            <Avatar nome={sessao.name} tamanho={38} />
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-[15px] font-semibold">{sessao.name}</span>
              <span className="text-[13px]">{ROTULO_ROLE[r]}</span>
            </div>
          </div>
          <Sair />
        </div>
        </MenuCelular>
        </div>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col gap-6 px-5 py-8 md:px-10 md:pb-12">{children}</main>
    </div>
  );
}
