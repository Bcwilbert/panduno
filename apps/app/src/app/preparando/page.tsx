import Link from "next/link";
import { redirect } from "next/navigation";
import { lerResolucao } from "@/lib/loja";
import { lojasDaPessoa } from "@/lib/contexto";
import { podeVerAssinaturaComLojaPausada } from "@/lib/permissoes";
import { BotaoSuporte, SuporteProvider } from "@/components/suporte";
import { IconeAtualizar, IconeCheck, IconeEscudo, IconeInfo, IconePausa, IconePessoa, IconeSuporteConversa } from "@/components/icones";
import { Logo, PandaCirculo } from "@/components/panda";
import { Sair } from "@/components/sair";
import { Atualizar } from "./atualizar";

export const metadata = { title: "Preparando sua loja" };
export const dynamic = "force-dynamic";

export default async function PreparandoPage() {
  const r = await lerResolucao();
  if (!r) redirect("/login");
  const { resolucao, sessao } = r;
  if (resolucao.tipo === "ok") redirect("/");
  if (resolucao.tipo === "seletor") redirect("/lojas");

  if (resolucao.tipo === "preparando") return <Preparando nomeLoja={resolucao.nomeLoja} />;
  if (resolucao.tipo === "suspensa") {
    const varias = (await lojasDaPessoa(sessao.identityId)).length > 1;
    return <Pausada nomeLoja={resolucao.nomeLoja} titular={podeVerAssinaturaComLojaPausada(resolucao.papel)} varias={varias} />;
  }
  return <SemLoja />;
}

function Moldura({ children, topoDireita }: { children: React.ReactNode; topoDireita?: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-creme">
      <header className="mx-auto flex w-full max-w-[1120px] items-center justify-between gap-3 px-6 pt-5 lg:px-14 lg:pt-8">
        <Logo className="-ml-1.5 lg:ml-0" />
        {topoDireita}
      </header>
      {children}
    </div>
  );
}

// O worker (Center) guarda o andamento do provisionamento; o produto não lê o banco do Center. Por isso o passo 2 aparece sempre
// "fazendo agora" enquanto a loja não abre: é verdade (a loja só abre quando o último passo termina) e a página se atualiza sozinha.
function Preparando({ nomeLoja }: { nomeLoja: string }) {
  return (
    <div className="flex min-h-screen flex-col bg-creme">
      <header className="mx-auto hidden w-full max-w-[1120px] px-14 pt-8 lg:block">
        <Logo />
      </header>
      <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col gap-5 px-6 pb-7 pt-9 lg:max-w-[780px] lg:justify-center lg:pt-0">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="lg:hidden"><PandaCirculo diametro={168} /></div>
          <div className="hidden lg:block"><PandaCirculo diametro={200} /></div>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-[32px] leading-[1.12] lg:text-[40px]">Preparando sua loja</h1>
            <p className="text-suave">Estamos montando um espaço só da {nomeLoja}. Leva só um instante.</p>
          </div>
        </div>
        <ol role="status" aria-label="Andamento da preparação" className="flex flex-col rounded-3xl border-2 border-linha bg-white px-[18px] py-1.5 lg:flex-row lg:px-2">
          <li className="flex min-h-[60px] flex-1 items-center gap-3.5 border-b border-linha lg:border-b-0 lg:border-r lg:px-3">
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-folha text-white"><IconeCheck tamanho={18} traco={3} /></span>
            <span className="flex flex-col"><span className="font-semibold">Assinatura confirmada</span><span className="text-sm text-folha-escuro">Pronto</span></span>
          </li>
          <li aria-current="step" className="flex min-h-[60px] flex-1 items-center gap-3.5 border-b border-linha lg:border-b-0 lg:border-r lg:px-3">
            <span aria-hidden="true" className="gira h-8 w-8 flex-none rounded-full border-4 border-rosa border-t-terracota-escuro" />
            <span className="flex flex-col"><span className="font-bold">Criando o espaço da loja</span><span className="text-sm text-rosa-texto">Fazendo agora</span></span>
          </li>
          <li className="flex min-h-[60px] flex-1 items-center gap-3.5 lg:px-3">
            <span aria-hidden="true" className="h-8 w-8 flex-none rounded-full border-2 border-dashed border-tracejado" />
            <span className="flex flex-col"><span className="font-semibold text-suave">Últimos ajustes</span><span className="text-sm text-suave">Em seguida</span></span>
          </li>
        </ol>
        <div className="flex items-start gap-3 rounded-2xl bg-salvia-fundo px-4 py-3.5 text-[15px] text-salvia-escuro lg:self-center">
          <IconeInfo className="mt-px text-folha-escuro" />
          <span>Pode deixar esta tela aberta. Quando terminar, a loja abre sozinha.</span>
        </div>
        <Atualizar />
        <div className="mt-auto flex flex-col items-center gap-1 lg:mt-2 lg:flex-row lg:justify-center lg:gap-2">
          <span className="text-center text-sm text-suave">Demorou mais de 2 minutos?</span>
          {/* Link comum, não <Link>: recarrega a página inteira e relê o estado da loja. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="link-texto">Tentar abrir a loja</a>
        </div>
      </main>
    </div>
  );
}

function Pausada({ nomeLoja, titular, varias }: { nomeLoja: string; titular: boolean; varias: boolean }) {
  const saida = varias ? (
    <Link href="/lojas" className="link-texto">Entrar em outra loja</Link>
  ) : (
    <Sair className="link-texto">Sair</Sair>
  );
  return (
    <SuporteProvider nomeLoja={nomeLoja}>
    <Moldura topoDireita={<div className="hidden lg:block">{saida}</div>}>
      <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col gap-[18px] px-6 pb-7 pt-4 lg:max-w-[1120px] lg:grid lg:grid-cols-2 lg:content-center lg:gap-x-16 lg:gap-y-5 lg:px-14 lg:pb-16 lg:pt-0">
        <div className="flex flex-col gap-3.5 pt-4 lg:col-start-1 lg:row-start-1 lg:self-end">
          <span className="flex h-[72px] w-[72px] items-center justify-center rounded-[22px] bg-mel-claro text-mel-escuro"><IconePausa /></span>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-[32px] leading-[1.12] lg:text-[40px]">Sua loja está pausada</h1>
            <p className="text-suave">A assinatura da loja {nomeLoja} não está ativa. Por isso a equipe não consegue entrar por enquanto.</p>
          </div>
        </div>
        <div className="flex flex-col rounded-3xl border-2 border-linha bg-white px-[18px] py-1.5 lg:col-start-2 lg:row-start-1 lg:self-end">
          <div className="flex min-h-16 items-center gap-3.5 border-b border-linha py-2.5">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-salvia-claro text-folha-escuro"><IconeEscudo /></span>
            <span className="flex flex-col"><span className="font-semibold">Seus dados continuam guardados</span><span className="text-sm text-suave">Setores, pessoas e equipamentos estão salvos.</span></span>
          </div>
          <div className="flex min-h-16 items-center gap-3.5 py-2.5">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-rosa text-rosa-texto"><IconeAtualizar /></span>
            <span className="flex flex-col"><span className="font-semibold">Volta a funcionar na hora</span><span className="text-sm text-suave">Assim que a assinatura for reativada.</span></span>
          </div>
        </div>
        <div className="flex flex-col gap-3 lg:col-start-1 lg:row-start-2 lg:flex-row lg:self-start">
          <BotaoSuporte className="btn-cta btn-cta-lg shrink-0 gap-2.5 whitespace-nowrap lg:px-7"><IconeSuporteConversa />Falar com o suporte</BotaoSuporte>
          {titular && <Link href="/assinatura" className="btn-sec btn-cta-lg shrink-0 whitespace-nowrap !h-[58px] !text-[18px] lg:px-7">Ver minha assinatura</Link>}
        </div>
        {!titular && (
          <div className="flex items-start gap-3 rounded-2xl bg-linha px-4 py-3.5 text-[15px] lg:col-start-2 lg:row-start-2 lg:self-start">
            <IconePessoa className="mt-px text-menu" />
            <span><span className="font-bold">Você não cuida da assinatura?</span> Avise o responsável pela loja. Só ele consegue reativar.</span>
          </div>
        )}
        <div className="mt-auto flex justify-center lg:hidden">{saida}</div>
      </main>
    </Moldura>
    </SuporteProvider>
  );
}

function SemLoja() {
  return (
    <div className="flex min-h-screen flex-col bg-creme">
      <header className="mx-auto hidden w-full max-w-[1120px] px-14 pt-8 lg:block"><Logo /></header>
      <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col gap-5 px-6 pb-7 pt-9 lg:max-w-[560px] lg:justify-center lg:pt-0">
        <div className="flex flex-col items-center gap-4 text-center">
          <PandaCirculo diametro={168} />
          <div className="flex flex-col gap-1.5">
            <h1 className="text-[32px] leading-[1.12] lg:text-[40px]">Nenhuma loja por aqui</h1>
            <p className="text-suave">Sua conta ainda não tem vínculo com uma loja. Peça um convite a quem cuida da loja: ele chega por e-mail.</p>
          </div>
        </div>
        <Sair className="link-texto mt-auto self-center">Entrar com outra conta</Sair>
      </main>
    </div>
  );
}
