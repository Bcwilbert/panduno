import Link from "next/link";
import { exigirModulo } from "@/lib/loja";
import { prisma } from "@/lib/db";
import { pode } from "@/lib/permissoes";
import { BotaoSuporte } from "@/components/suporte";
import { primeiroNome, saudacao } from "@/lib/visual";
import { listarModelos } from "@/lib/loja/modelos";
import { indicadoresDaLoja, precisaDeVoce, rotinasDeHoje } from "@/lib/loja/hoje";
import { cabecalhoHoje, FILTROS, HojeGerente, HojeOperador, type Filtro } from "@/components/hoje-turno";
import { IconeCelular, IconeCheck, IconeSetaDireita } from "@/components/icones";
import { Simbolo } from "@/components/panda";
import { temResultado } from "@/lib/onboarding/resultado";

export const metadata = { title: "Hoje" };

type Passo = { feito: boolean; titulo: string; texto: string; resumo?: string; href: string; ver: string; acao: string };

const lista = (nomes: string[]) => (nomes.length <= 1 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export default async function HojePage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const ctx = await exigirModulo("CHECKLISTS");
  const { f } = await searchParams;
  const filtro: Filtro = FILTROS.some((x) => x.v === f) ? (f as Filtro) : "todas";
  const gestor = pode(ctx.ator, "pessoas.ver");
  const agora = new Date();
  const hoje = await rotinasDeHoje(ctx, { soMinhas: !gestor, agora });
  // Conhecer a loja com o Panduno (onboarding-ia): o titular consulta de novo a sugestão daqui.
  const sugestaoDoPanduno = await temResultado(ctx);
  const cabecalho = (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h1 className="titulo-pagina">{saudacao(agora)}, {primeiroNome(ctx.nomeUsuario)}</h1>
        <p className="text-suave">{cabecalhoHoje(agora, hoje.fuso)}</p>
      </div>
      {sugestaoDoPanduno && (
        <Link href="/conhecer-a-loja/resultado" className="flex min-h-14 items-center gap-3 rounded-2xl border-2 border-borda bg-white px-4 font-semibold transition hover:border-espresso lg:max-w-md">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/simbolo-micro.svg" alt="" width={32} height={32} />
          <span className="flex-1">Sugestão do Panduno: abertura de caixa</span>
          <IconeSetaDireita className="text-suave" />
        </Link>
      )}
    </div>
  );
  const ajuda = <BotaoSuporte className="link-texto text-[15px]">Precisa de ajuda? Falar com o suporte</BotaoSuporte>;

  if (!gestor) {
    const setores = await ctx.db.sector.findMany({ where: { id: { in: ctx.ator.setorIds }, ativo: true }, orderBy: { nome: "asc" }, select: { nome: true } });
    if (setores.length === 0) {
      return (
        <>
          {cabecalho}
          <section className="flex items-center gap-3 rounded-3xl bg-salvia-claro p-5 lg:max-w-2xl lg:p-[22px]">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <h2 className="text-[21px] leading-[1.15] lg:text-[22px]">Você ainda não tem tarefas</h2>
              <p className="text-[15px]">Você ainda não está em nenhum setor. Peça ao seu gerente para incluir você.</p>
            </div>
            <Simbolo tamanho={84} className="flex-none" />
          </section>
          <div className="self-center lg:self-start">{ajuda}</div>
        </>
      );
    }
    return (
      <>
        {cabecalho}
        <HojeOperador hoje={hoje} filtro={filtro} />
        <div className="self-center lg:self-start">{ajuda}</div>
      </>
    );
  }

  const modelosPublicados = (await listarModelos(ctx)).filter((m) => m.versaoPublicada && m.estado === "ATIVO").length;
  if (modelosPublicados > 0) {
    const [ind, precisa] = await Promise.all([indicadoresDaLoja(ctx, agora), precisaDeVoce(ctx, hoje)]);
    return (
      <>
        {cabecalho}
        <HojeGerente hoje={hoje} filtro={filtro} ind={ind} precisa={precisa} />
        <div className="self-center lg:self-start">{ajuda}</div>
      </>
    );
  }

  const [setores, equipamentos, pessoas, convites] = await Promise.all([
    ctx.db.sector.findMany({ where: { ativo: true }, orderBy: { nome: "asc" }, select: { nome: true } }),
    ctx.db.equipment.count({ where: { ativo: true } }),
    prisma.tenantMembership.count({ where: { tenantId: ctx.tenantId, estado: "ATIVO" } }),
    prisma.tenantInvite.count({ where: { tenantId: ctx.tenantId, usadoEm: null, revogadoEm: null, expiraEm: { gt: new Date() } } }),
  ]);
  const convidadas = pessoas - 1 + convites;
  const passos: Passo[] = [
    {
      feito: setores.length > 0,
      titulo: "Criar os setores",
      texto: "Cozinha, Salão, Caixa: cada setor tem sua equipe e suas rotinas.",
      resumo: `Feito: ${lista(setores.slice(0, 3).map((s) => s.nome))}${setores.length > 3 ? ` e mais ${setores.length - 3}` : ""}`,
      href: "/setores",
      ver: "Ver setores",
      acao: "Criar os setores",
    },
    {
      feito: pessoas + convites > 1,
      titulo: "Convidar a equipe",
      texto: "Cada pessoa entra só nos setores que você escolher.",
      resumo: `Feito: ${plural(convidadas, "pessoa convidada", "pessoas convidadas")}`,
      href: "/pessoas",
      ver: "Ver pessoas",
      acao: "Convidar a equipe",
    },
    {
      feito: equipamentos > 0,
      titulo: "Cadastrar os equipamentos",
      texto: "Geladeira, fritadeira e o que mais entra nas conferências do turno.",
      resumo: `Feito: ${plural(equipamentos, "equipamento cadastrado", "equipamentos cadastrados")}`,
      href: "/equipamentos",
      ver: "Ver equipamentos",
      acao: "Cadastrar equipamentos",
    },
  ];
  passos.push({
    feito: false,
    titulo: "Montar as rotinas do turno",
    texto: "Abertura, fechamento e limpeza de cada setor.",
    href: "/modelos",
    ver: "Ver modelos",
    acao: "Montar as rotinas",
  });
  const feitos = passos.filter((p) => p.feito).length;
  const daVez = passos.findIndex((p) => !p.feito);

  return (
    <>
      {cabecalho}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-6">
        <aside className="flex flex-col gap-4 lg:order-last">
          <section className="flex items-center gap-3 rounded-3xl bg-salvia-claro py-[18px] pl-5 pr-4 lg:p-[22px]">
            <div className="flex min-w-0 flex-1 flex-col gap-2.5 lg:gap-3.5">
              <h2 className="text-[21px] leading-[1.15] lg:text-[22px]">Falta pouco para a loja começar a rodar</h2>
              <div role="img" aria-label={`${feitos} de 4 passos feitos`} className="flex h-3 overflow-hidden rounded-md bg-white">
                <span className="rounded-md bg-folha" style={{ width: `${(feitos / 4) * 100}%` }} />
              </div>
              <span className="text-sm font-semibold text-salvia-escuro lg:text-[15px]">{feitos} de 4 passos feitos</span>
            </div>
            <Simbolo tamanho={84} className="flex-none lg:h-[76px] lg:w-[76px]" />
          </section>
          <div className="hidden items-start gap-3.5 rounded-[20px] border-2 border-linha bg-white px-[18px] py-4 lg:flex">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-mel-claro text-mel-escuro"><IconeCelular /></span>
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold">No turno, a equipe usa o celular</span>
              <span className="text-[15px] text-suave">Aqui no computador fica mais fácil cadastrar tudo de uma vez.</span>
            </span>
          </div>
          <div className="hidden lg:block">{ajuda}</div>
        </aside>

        <section className="flex min-w-0 flex-col gap-3">
          <h2 className="mb-0.5 hidden text-[21px] lg:block">Para a loja começar a rodar</h2>
          {passos.map((p, i) =>
            p.feito ? (
              <Link key={p.titulo} href={p.href} className="flex items-center gap-3.5 rounded-[20px] border-2 border-borda bg-white px-4 py-3.5 lg:gap-4 lg:px-[18px] lg:py-4">
                <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-folha text-white lg:h-10 lg:w-10"><IconeCheck traco={3} /></span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold lg:text-[17px]">{p.titulo}</span>
                  <span className="text-sm text-suave lg:text-[15px]">{p.resumo}</span>
                </span>
                <span className="hidden flex-none items-center gap-1 text-[15px] font-semibold lg:flex">{p.ver}<IconeSetaDireita /></span>
                <IconeSetaDireita className="text-suave lg:hidden" />
              </Link>
            ) : i === daVez ? (
              <div key={p.titulo} className="flex flex-col gap-3.5 rounded-[20px] border-[3px] border-espresso bg-white p-4 lg:flex-row lg:items-center lg:gap-4 lg:p-5">
                <div className="flex flex-1 items-start gap-3.5 lg:items-center lg:gap-4">
                  <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-espresso font-bold text-marfim lg:h-10 lg:w-10">{i + 1}</span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[17px] font-bold lg:text-lg">{p.titulo}</span>
                    <span className="text-[15px] text-suave">{p.texto}</span>
                  </span>
                </div>
                <Link href={p.href} className="btn-cta lg:h-[52px] lg:flex-none lg:px-[22px] lg:text-base">{p.acao}</Link>
              </div>
            ) : (
              <Link key={p.titulo} href={p.href} className="flex items-center gap-3.5 rounded-[20px] border-2 border-borda bg-white px-4 py-3.5 lg:gap-4 lg:px-[18px] lg:py-4">
                <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full border-2 border-campo font-bold text-suave lg:h-10 lg:w-10">{i + 1}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold lg:text-[17px]">{p.titulo}</span>
                  <span className="text-sm text-suave lg:text-[15px]">{p.texto}</span>
                </span>
                <IconeSetaDireita className="text-suave" />
              </Link>
            ),
          )}
        </section>
        <div className="self-center lg:hidden">{ajuda}</div>
      </div>
    </>
  );
}
