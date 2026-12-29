import { Fragment } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { DICA_PLANILHA_CELULAR } from "@/lib/email";
import { consultarKit, type EstadoKit } from "@/lib/kit";
import { ehPlanilha, itensDe, PAGINA_TEXTO, partesDoTitulo, type ItemDaCompra } from "@/lib/produtos";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { absolute: "Sua compra | Panduno" },
  robots: { index: false, follow: false },
  // O endereço é a chave da compra: não vai para outros sites pelo cabeçalho Referer.
  referrer: "no-referrer",
};

const CONTATO = "contato@panduno.com.br";

const AVISOS: Record<Exclude<EstadoKit, "paga">, { titulo: string; texto: string }> = {
  aguardando: {
    titulo: "Estamos esperando o seu pagamento",
    texto: "Pagou com Pix? A confirmação costuma levar poucos instantes. Esta página se atualiza sozinha e o link também chega no e-mail da compra.",
  },
  nao_encontrada: {
    titulo: "Não encontramos esta compra",
    texto: "Confira se o endereço está completo. O jeito mais fácil é abrir o link que enviamos para o e-mail da compra.",
  },
  indisponivel: {
    titulo: "Não conseguimos conferir a compra agora",
    texto: "Espere alguns minutos e abra esta página de novo. Se você pagou, a sua compra está guardada.",
  },
};

const foco = "focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-mel";
const botao = `inline-flex min-h-[60px] w-full items-center justify-center rounded-[14px] bg-terracota-escuro px-8 text-center text-lg font-semibold text-white transition hover:bg-espresso active:scale-[0.97] ${foco}`;

export default async function KitPage({ searchParams }: { searchParams: Promise<{ session_id?: string | string[] }> }) {
  const { session_id } = await searchParams;
  const sessao = typeof session_id === "string" ? session_id : "";
  const { estado, produtos } = await consultarKit(sessao, await headers());
  const compra = await Promise.all(produtos.map(async (p) => ({ ...p, itens: await itensDe(p) })));
  const titulo = estado === "paga" ? partesDoTitulo(produtos) : null;
  // A orientação do celular vale para qualquer planilha: basta uma vez.
  const primeiraPlanilha = compra.flatMap((p) => p.itens).find((i) => ehPlanilha(i) && i.disponivel);
  const varios = compra.length > 1;
  const cartoes = (itens: ItemDaCompra[]) => (
    <ul className="grid gap-5 md:grid-cols-2">
      {itens.map((i) => {
        const Titulo = varios ? "h3" : "h2";
        const endereco = new URLSearchParams({ ...(i.nome ? { nome: i.nome } : {}), session_id: sessao });
        return (
          <li key={i.arquivo} className="flex flex-col gap-6 rounded-[28px] border-2 border-borda bg-white p-6 md:p-8">
            <div className="flex-1">
              <Titulo className="text-[28px] leading-tight">{i.titulo}</Titulo>
              <p className="mt-2">{i.texto}</p>
              {i === primeiraPlanilha && <p className="mt-4 text-base">{DICA_PLANILHA_CELULAR}</p>}
            </div>
            {i.disponivel ? (
              <a href={`${i.id === "texto-pagina" ? PAGINA_TEXTO : `/api/kit/${i.id}`}?${endereco}`} className={botao}>{i.botao}</a>
            ) : (
              <p className="rounded-[14px] bg-marfim p-4 text-base">
                Este arquivo não está disponível agora. Tente de novo mais tarde ou escreva para {CONTATO}: a sua compra está garantida.
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="flex min-h-screen flex-col text-lg leading-normal">
      {estado === "aguardando" && <meta httpEquiv="refresh" content="15" />}
      <header className="mx-auto flex h-[76px] w-full max-w-[1240px] items-center px-5 md:px-10">
        <a href="https://panduno.com.br" className={`rounded-lg ${foco}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-horizontal.svg" alt="Panduno" width={150} height={47} className="-ml-2 w-[124px] md:w-[150px]" />
        </a>
      </header>

      <main className="mx-auto w-full max-w-[1240px] flex-1 px-5 pt-6 pb-16 md:px-10 lg:pt-10">
        {titulo ? (
          <>
            <div className="grid items-center gap-8 lg:grid-cols-[1.08fr_0.92fr] lg:gap-10">
              <div className="flex flex-col items-start gap-6">
                <span className="rounded-full bg-salvia-200 px-4 py-1.5 text-[15px] font-semibold text-salvia-escuro">Pagamento confirmado</span>
                <h1 className="text-[clamp(42px,5.6vw,76px)] leading-none tracking-[-0.015em] text-balance">
                  {titulo.donos.map((d) => (
                    <Fragment key={d.marca}>
                      {d.antes}{" "}
                      <span className="box-decoration-clone bg-[linear-gradient(to_top,transparent_8%,rgb(239_182_91/0.55)_8%,rgb(239_182_91/0.55)_38%,transparent_38%)]">{d.marca}</span>
                    </Fragment>
                  ))}{" "}
                  {titulo.verbo}.
                </h1>
                <p className="max-w-[560px] text-xl leading-relaxed">
                  {varios ? "Os arquivos estão separados por produto. Baixe todos e guarde o link que enviamos por e-mail." : compra[0].orientacao}
                </p>
              </div>
              <div className="relative mx-auto hidden aspect-square w-full max-w-[400px] lg:block" aria-hidden="true">
                <span className="absolute inset-[7%] rounded-full bg-mel-200" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/panda-hero.webp" alt="" width={1024} height={1186} className="relative h-full w-full object-contain" />
              </div>
            </div>

            <div className="mt-10 lg:mt-12">
              {varios
                ? compra.map((p) => (
                    <section key={p.env} className="mb-12">
                      <h2 className="text-[32px] leading-tight">{p.nome}</h2>
                      <p className="mt-2 mb-5 max-w-[760px]">{p.orientacao}</p>
                      {cartoes(p.itens)}
                    </section>
                  ))
                : cartoes(compra[0].itens)}
            </div>

            <section className="mt-5 rounded-[28px] bg-marfim p-6 md:p-8">
              <h2 className="text-[22px]">O arquivo não baixou?</h2>
              <p className="mt-2 max-w-[760px]">
                O navegador do Instagram pode bloquear downloads. Abra o link que enviamos para o e-mail da compra no navegador do
                celular ou no computador. Ele serve para baixar de novo quando você precisar.
              </p>
            </section>
          </>
        ) : (
          <div className="mx-auto mt-6 flex max-w-[680px] flex-col items-start gap-5 rounded-[28px] border-2 border-borda bg-white p-6 md:p-10" role="status">
            <h1 className="text-[clamp(32px,4.2vw,48px)] leading-[1.06] text-balance">{AVISOS[estado as keyof typeof AVISOS].titulo}</h1>
            <p>{AVISOS[estado as keyof typeof AVISOS].texto}</p>
          </div>
        )}
      </main>

      <footer className="border-t border-borda px-5 py-8 text-center text-base">
        Precisa de ajuda? Escreva para{" "}
        <a href={`mailto:${CONTATO}`} className={`rounded font-semibold underline ${foco}`}>{CONTATO}</a>
      </footer>
    </div>
  );
}
