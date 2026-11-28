import { redirect } from "next/navigation";
import { getSessao } from "@/lib/sessao";
import { lojasDaPessoa, setoresDaPessoa, type LojaDaPessoa } from "@/lib/contexto";
import { ROTULO_PAPEL } from "@/lib/permissoes";
import { Avatar, IniciaisLoja } from "@/components/avatar";
import { IconePausa, IconeSeta, IconeSetaDireita } from "@/components/icones";
import { Logo } from "@/components/panda";
import { Sair } from "@/components/sair";
import { escolherLoja } from "./actions";

export const metadata = { title: "Escolha a loja" };
export const dynamic = "force-dynamic";

const juntar = (nomes: string[]) => (nomes.length <= 1 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`);

function funcao(l: LojaDaPessoa, setores: string[]): string {
  if (l.papel === "TITULAR") return "Você é responsável pela loja";
  if (setores.length > 0) return `Você trabalha ${setores.length === 1 ? "no setor" : "nos setores"} ${juntar(setores)}`;
  return `Você é ${ROTULO_PAPEL[l.papel].toLowerCase()}`;
}

export default async function LojasPage() {
  const sessao = await getSessao();
  if (!sessao) redirect("/login");
  const lojas = await lojasDaPessoa(sessao.identityId);
  if (lojas.length <= 1) redirect("/");
  const setoresPorLoja = await Promise.all(lojas.map((l) => (l.status === "READY" && l.papel !== "TITULAR" ? setoresDaPessoa(l.tenantId, sessao.identityId) : Promise.resolve([]))));

  return (
    <div className="flex min-h-screen flex-col bg-creme">
      <header className="mx-auto flex w-full max-w-[1120px] items-center justify-between gap-3 px-6 pt-5 lg:px-14 lg:pt-8">
        <Logo className="-ml-1.5 lg:ml-0" />
        <div className="flex items-center gap-2.5">
          <span className="hidden text-[15px] font-semibold sm:inline">{sessao.nome}</span>
          <Avatar nome={sessao.nome} tamanho={40} />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col gap-[18px] px-6 pb-7 pt-3 lg:max-w-[1120px] lg:items-center lg:justify-center lg:px-14 lg:pb-16">
        <div className="flex flex-col gap-1 pt-3 lg:items-center lg:text-center">
          <h1 className="text-[32px] leading-[1.12] lg:text-[40px]">Escolha a loja</h1>
          <p className="text-suave">Você trabalha em mais de uma. Em qual vai entrar agora?</p>
        </div>
        <ul className="flex w-full flex-col gap-3 lg:flex-row lg:flex-wrap lg:justify-center lg:gap-5">
          {lojas.map((l, i) => {
            const pausada = l.status !== "READY" && l.status !== "PREPARING";
            const preparando = l.status === "PREPARING";
            return (
              <li key={l.tenantId} className="lg:w-[300px]">
                <form action={escolherLoja.bind(null, l.tenantId)} className="h-full">
                  <button className="flex min-h-[84px] w-full items-center gap-3.5 rounded-[20px] border-2 border-borda bg-white py-3.5 pl-4 pr-3 text-left transition hover:border-espresso lg:h-full lg:min-h-[176px] lg:flex-col lg:items-start lg:gap-3 lg:rounded-3xl lg:p-5">
                    <IniciaisLoja nome={l.nome} tamanho={52} />
                    <span className="flex min-w-0 flex-1 flex-col items-start gap-1 lg:flex-none">
                      <span className="font-titulo text-xl font-semibold leading-[1.15] lg:text-2xl">{l.nome}</span>
                      {pausada ? (
                        <span className="pill pill-vermelho !px-2.5 !py-0.5"><IconePausa tamanho={15} />Loja pausada</span>
                      ) : preparando ? (
                        <span className="pill pill-mel !px-2.5 !py-0.5">Preparando a loja</span>
                      ) : (
                        <span className="text-sm text-suave">{funcao(l, setoresPorLoja[i])}</span>
                      )}
                    </span>
                    <IconeSetaDireita tamanho={22} className="text-suave lg:hidden" />
                    <span className="mt-auto hidden items-center gap-1.5 text-[15px] font-semibold lg:flex">
                      {pausada ? "Ver o que aconteceu" : preparando ? "Ver o andamento" : "Entrar"}
                      <IconeSeta />
                    </span>
                  </button>
                </form>
              </li>
            );
          })}
        </ul>
        <p className="text-sm text-suave lg:text-center">Dá para trocar de loja depois, <span className="lg:hidden">tocando no nome dela no alto da tela.</span><span className="hidden lg:inline">clicando no nome dela no menu.</span></p>
        <Sair className="link-texto mt-auto self-center lg:mt-0">Entrar com outra conta</Sair>
      </main>
    </div>
  );
}
