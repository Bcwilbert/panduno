import Link from "next/link";
import type { ContextoLoja } from "@/lib/contexto";
import { menuPara, modulosAcessiveis, pode, ROTULO_PAPEL, veTelaInicial } from "@/lib/permissoes";
import { modulosContratados } from "@/lib/loja/assinatura";
import { contarNaoLidos } from "@/lib/chamados/servico";
import { Avatar, IniciaisLoja } from "@/components/avatar";
import { IconeSair, IconeSetaBaixo, IconeSuporte, IconeTrocar } from "@/components/icones";
import { BotaoSuporte, SuporteProvider } from "@/components/suporte";
import { MenuConta } from "@/components/menu-conta";
import { AtalhosLoja, BarraInferior, NavAssinatura, NavChamados, NavLoja, type Contadores, type NavDados } from "@/components/nav-loja";
import { SeletorModulo } from "@/components/seletor-modulo";
import { Sair } from "@/components/sair";

// Moldura das telas da loja. Computador: menu lateral claro. Celular: topo com a loja e o avatar, barra de baixo fixa.
// O menu mostra as páginas do módulo em que a pessoa está (ou o nível da loja) e só esconde o que ela não pode abrir;
// cada página e ação confere a permissão de novo no servidor.
export async function CascaLoja({ ctx, varias, contadores = {}, children }: { ctx: ContextoLoja; varias: boolean; contadores?: Contadores; children: React.ReactNode }) {
  const contratados = await modulosContratados(ctx.tenantId);
  const acessiveis = modulosAcessiveis(ctx.ator, contratados);
  const nav: NavDados = {
    modulos: acessiveis.map((m) => ({ chave: m.chave, menu: menuPara(ctx.ator, m.chave) })),
    loja: menuPara(ctx.ator, null).filter((i) => i !== "assinatura"),
  };
  // Seletor de módulo: só para quem passa pela tela inicial (titular, gerente, 2+ módulos). Colaborador com um módulo só não vê.
  const seletor = acessiveis.length > 0 && veTelaInicial(ctx.ator, contratados) ? acessiveis.map((m) => ({ chave: m.chave, nome: m.nome, inicio: m.inicio })) : null;
  const verAssinatura = pode(ctx.ator, "assinatura.ver");
  const papel = `${ROTULO_PAPEL[ctx.papel]}${ctx.ator.revisor && ctx.papel !== "TITULAR" ? " · Revisor" : ""}`;
  const naoLidos = await contarNaoLidos(ctx.ator.identityId, ctx.tenantId);
  const barraInferior = true;
  const dadosConta = { nome: ctx.nomeUsuario, papel, loja: ctx.nomeLoja, mostrarAssinatura: verAssinatura, varias, naoLidos };

  const cartaoLoja = (
    <>
      <IniciaisLoja nome={ctx.nomeLoja} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[13px] text-suave">Loja</span>
        <span className="font-bold leading-tight">{ctx.nomeLoja}</span>
      </span>
      {varias && <IconeTrocar className="text-suave" />}
    </>
  );

  return (
    <SuporteProvider nomeLoja={ctx.nomeLoja}>
    <div className="flex min-h-screen flex-col lg:flex-row">
      <aside className="hidden w-[272px] flex-none border-r-2 border-linha bg-white lg:block">
        <div className="sticky top-0 flex h-screen flex-col gap-[18px] overflow-y-auto px-4 pb-4 pt-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-horizontal.svg" alt="Panduno" className="-ml-0.5 h-12 w-[154px] self-start" />
          {varias ? (
            <Link href="/lojas" aria-label={`Trocar de loja. Loja atual: ${ctx.nomeLoja}`} className="flex min-h-16 items-center gap-2.5 rounded-2xl border-2 border-borda bg-creme py-2.5 pl-3 pr-2.5 transition hover:border-espresso">
              {cartaoLoja}
            </Link>
          ) : (
            <div className="flex min-h-16 items-center gap-2.5 rounded-2xl border-2 border-borda bg-creme py-2.5 pl-3 pr-2.5">{cartaoLoja}</div>
          )}
          {seletor && <SeletorModulo modulos={seletor} variante="lateral" />}
          <NavLoja nav={nav} contadores={contadores} />
          <div className="mt-auto flex flex-col gap-1 border-t-2 border-linha pt-3.5">
            <AtalhosLoja nav={nav} />
            {verAssinatura && <NavAssinatura />}
            <NavChamados naoLidos={naoLidos} />
            <BotaoSuporte className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left font-semibold text-menu transition hover:bg-linha/60">
              <IconeSuporte />Falar com o suporte
            </BotaoSuporte>
            <div className="mt-2 flex items-center gap-2.5 pl-1.5">
              <Avatar nome={ctx.nomeUsuario} tamanho={40} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-semibold leading-tight">{ctx.nomeUsuario}</span>
                <span className="text-[13px] text-suave">{papel}</span>
              </span>
              <Sair rotulo="Sair da conta" className="flex h-11 w-11 flex-none items-center justify-center rounded-xl text-menu transition hover:bg-linha/60">
                <IconeSair />
              </Sair>
            </div>
          </div>
        </div>
      </aside>

      <header className="mx-auto flex w-full max-w-[640px] items-center justify-between gap-3 px-5 pb-1 pt-3 lg:hidden">
        {varias ? (
          <Link href="/lojas" aria-label={`Trocar de loja. Loja atual: ${ctx.nomeLoja}`} className="flex min-h-11 min-w-0 items-center gap-2 font-semibold">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/simbolo.svg" alt="" className="h-[38px] w-[38px] flex-none" />
            <span className="truncate">{ctx.nomeLoja}</span>
            <IconeSetaBaixo />
          </Link>
        ) : (
          <div className="flex min-h-11 min-w-0 items-center gap-2 font-semibold">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/simbolo.svg" alt="" className="h-[38px] w-[38px] flex-none" />
            <span className="truncate">{ctx.nomeLoja}</span>
          </div>
        )}
        <MenuConta {...dadosConta} />
      </header>
      {seletor && (
        <div className="mx-auto flex w-full max-w-[640px] flex-col px-5 pb-1 lg:hidden">
          <SeletorModulo modulos={seletor} variante="topo" />
        </div>
      )}

      <main className={`min-w-0 flex-1 px-5 pt-2 lg:px-10 lg:pb-10 lg:pt-8 ${barraInferior ? "pb-28" : "pb-8"}`}>
        <div className="mx-auto flex w-full max-w-[640px] flex-col gap-4 lg:max-w-[1120px] lg:gap-6">{children}</div>
      </main>
      {barraInferior && <BarraInferior nav={nav} contadores={contadores} conta={dadosConta} />}
    </div>
    </SuporteProvider>
  );
}
