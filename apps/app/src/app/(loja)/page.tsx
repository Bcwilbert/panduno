import Link from "next/link";
import { redirect } from "next/navigation";
import { exigirLoja } from "@/lib/loja";
import { modulosContratados } from "@/lib/loja/assinatura";
import { resumoChecklists } from "@/lib/loja/resumo-modulos";
import { cartoesDeModulos, menuPara, moduloDireto, type CartaoModulo, type ItemMenu } from "@/lib/permissoes";
import { primeiroNome, saudacao } from "@/lib/visual";
import { IconeAlerta, IconeAssinatura, IconeChamados, IconeEquipamentos, IconePessoas, IconeSetaDireita, IconeSetores } from "@/components/icones";
import { IconeModulo } from "@/components/modulos";
import { Pill } from "@/components/pill";
import { BotaoSuporte } from "@/components/suporte";
import { situacaoOnboarding } from "@/lib/onboarding/conversa";
import { CartaoRetomada } from "@/components/onboarding";

export const metadata = { title: "Início" };
export const dynamic = "force-dynamic";

const ATALHOS: Partial<Record<ItemMenu, { href: string; rotulo: string; icone: React.ReactNode }>> = {
  setores: { href: "/setores", rotulo: "Setores", icone: <IconeSetores /> },
  pessoas: { href: "/pessoas", rotulo: "Pessoas", icone: <IconePessoas /> },
  equipamentos: { href: "/equipamentos", rotulo: "Equipamentos", icone: <IconeEquipamentos /> },
  assinatura: { href: "/assinatura", rotulo: "Minha assinatura", icone: <IconeAssinatura /> },
};

const caixaIcone = "flex h-12 w-12 flex-none items-center justify-center rounded-2xl bg-rosa text-rosa-texto";
const cartaoBase = "flex min-h-[132px] flex-col gap-3 rounded-[20px] border-2 bg-white p-5";

function Cartao({ c, resumo }: { c: CartaoModulo; resumo?: string }) {
  const { modulo: m, estado } = c;
  const cabeca = (
    <div className="flex items-start gap-3.5">
      <span className={caixaIcone}><IconeModulo chave={m.chave} /></span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-[19px] font-bold leading-tight">{m.nome}</span>
          {estado === "NAO_CONTRATADO" && <Pill tom="mel">Não contratado</Pill>}
          {estado === "EM_BREVE" && <Pill tom="bege">Em breve</Pill>}
        </span>
        <span className="text-[15px] text-suave">{m.descricao}</span>
      </span>
    </div>
  );
  if (estado === "CONTRATADO") {
    return (
      <Link href={m.inicio} className={`${cartaoBase} border-borda transition hover:border-espresso`}>
        {cabeca}
        <span className="mt-auto flex items-center gap-2 border-t-2 border-linha pt-3 text-[15px]">
          <span className="min-w-0 flex-1 font-semibold">{resumo ?? "Abrir"}</span>
          <IconeSetaDireita className="text-suave" />
        </span>
      </Link>
    );
  }
  return (
    <div className={`${cartaoBase} border-linha`}>
      {cabeca}
      <div className="mt-auto border-t-2 border-linha pt-3">
        <BotaoSuporte predefinido={{ tipo: "SUGESTAO", assunto: `Quero conhecer o módulo ${m.nome}` }} className="btn-leve">
          Quero conhecer
        </BotaoSuporte>
      </div>
    </div>
  );
}

export default async function InicioPage({ searchParams }: { searchParams: Promise<{ aviso?: string }> }) {
  const ctx = await exigirLoja();
  const contratados = await modulosContratados(ctx.tenantId);
  // Colaborador com um módulo só não passa por aqui: entra direto nele.
  const direto = moduloDireto(ctx.ator, contratados);
  if (direto) redirect(direto.inicio);

  // Conhecer a loja com o Panduno (onboarding-ia): na primeira passagem pelo Início, o titular elegível vê a
  // apresentação, uma vez só. Links diretos para os módulos não passam por aqui e nunca são desviados.
  const onboarding = await situacaoOnboarding(ctx);
  // Só redireciona: a apresentação conta como vista quando a tela do aviso aparece (ou com "Começar"/"Agora não").
  if (onboarding.desviar) redirect("/conhecer-a-loja");

  const { aviso } = await searchParams;
  const cartoes = cartoesDeModulos(ctx.ator, contratados);
  const resumoDeChecklists = cartoes.some((c) => c.modulo.chave === "CHECKLISTS" && c.estado === "CONTRATADO") ? await resumoChecklists(ctx) : undefined;
  const atalhos = menuPara(ctx.ator, null).flatMap((i) => ATALHOS[i] ?? []);
  const semModulo = cartoes.length === 0;

  return (
    <>
      <div className="flex flex-col gap-0.5">
        <h1 className="titulo-pagina">Olá, {primeiroNome(ctx.nomeUsuario)} 👋</h1>
        <p className="text-suave">{semModulo ? ctx.nomeLoja : `${saudacao()}! Escolha um módulo para começar.`}</p>
      </div>

      {onboarding.cartaoNoInicio && <CartaoRetomada />}

      {aviso === "modulo" && (
        <p role="status" className="flex items-start gap-3 rounded-2xl bg-mel-claro p-4 text-[15px] text-mel-escuro">
          <IconeAlerta className="mt-0.5" />
          <span>Esse módulo não está disponível para a sua loja. Escolha um dos módulos abaixo.</span>
        </p>
      )}

      {semModulo ? (
        <section className="flex flex-col gap-2 rounded-3xl bg-salvia-claro p-5 lg:max-w-2xl lg:p-[22px]">
          <h2 className="text-[21px] leading-[1.15]">Nenhum módulo liberado para você</h2>
          <p className="text-[15px]">A loja ainda não tem um módulo ativo. Fale com quem cuida da loja ou com o suporte.</p>
        </section>
      ) : (
        <section aria-label="Módulos" className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {cartoes.map((c) => (
            <Cartao key={c.modulo.chave} c={c} resumo={c.modulo.chave === "CHECKLISTS" ? resumoDeChecklists : undefined} />
          ))}
        </section>
      )}

      <section aria-label="Da loja" className="flex flex-col gap-3">
        <h2 className="text-[21px]">Da loja</h2>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {[...atalhos, { href: "/chamados", rotulo: "Chamados de suporte", icone: <IconeChamados /> }].map((a) => (
            <Link key={a.href} href={a.href} className="flex min-h-14 items-center gap-3 rounded-2xl border-2 border-borda bg-white px-4 font-semibold transition hover:border-espresso">
              <span className="text-menu">{a.icone}</span>
              <span className="flex-1">{a.rotulo}</span>
              <IconeSetaDireita className="text-suave" />
            </Link>
          ))}
        </div>
        <div><BotaoSuporte className="link-texto text-[15px]">Precisa de ajuda? Falar com o suporte</BotaoSuporte></div>
      </section>
    </>
  );
}
