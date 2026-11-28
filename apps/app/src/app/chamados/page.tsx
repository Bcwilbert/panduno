import Link from "next/link";
import { redirect } from "next/navigation";
import { IconeChamados, IconeSetaDireita } from "@/components/icones";
import { BotaoSuporte } from "@/components/suporte";
import { autorDoSuporte } from "@/lib/chamados/contexto";
import { codigoDoChamado, ROTULO_STATUS, ROTULO_TIPO, tituloDoChamado, type Tipo } from "@/lib/chamados/regras";
import { listarChamados } from "@/lib/chamados/servico";
import { CLASSE_STATUS, dataHora } from "@/lib/chamados/visual";

export const metadata = { title: "Chamados de suporte" };
export const dynamic = "force-dynamic";

export default async function ChamadosPage() {
  const autor = await autorDoSuporte();
  if (!autor) redirect("/");
  const chamados = await listarChamados(autor);
  const todos = autor.papel === "TITULAR";
  return (
    <>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-0.5">
          <h1 className="titulo-pagina">Chamados de suporte</h1>
          <p className="text-suave">{todos ? "Os chamados da loja e as respostas da nossa equipe." : "Os seus chamados e as respostas da nossa equipe."}</p>
        </div>
        <BotaoSuporte className="btn-cta lg:px-7">Novo chamado</BotaoSuporte>
      </div>

      {chamados.length === 0 ? (
        <section className="flex flex-col items-center gap-3 rounded-3xl border-2 border-linha bg-white p-8 text-center lg:max-w-2xl">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rosa text-rosa-texto"><IconeChamados tamanho={28} /></span>
          <h2 className="text-[21px]">Nenhum chamado por aqui</h2>
          <p className="text-[15px] text-suave">Quando você pedir ajuda, mandar uma dúvida ou uma sugestão, a conversa com a nossa equipe fica aqui.</p>
        </section>
      ) : (
        <ul className="flex flex-col gap-3 lg:max-w-3xl">
          {chamados.map((c) => (
            <li key={c.id}>
              <Link href={`/chamados/${c.id}`} className={`flex items-center gap-3 rounded-[20px] border-2 bg-white p-4 transition hover:border-espresso ${c.naoLido ? "border-terracota-escuro" : "border-borda"}`}>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-bold text-suave">{codigoDoChamado(c.numero)}</span>
                    <span className={`pill ${CLASSE_STATUS[c.status]}`}>{ROTULO_STATUS[c.status]}</span>
                    <span className="pill pill-neutro">{ROTULO_TIPO[c.tipo as Tipo]}</span>
                    {c.naoLido && <span className="pill bg-terracota-escuro text-white">Resposta nova</span>}
                  </div>
                  <p className={`truncate text-[17px] ${c.naoLido ? "font-bold" : "font-semibold"}`}>{tituloDoChamado(c.assunto, c.primeiraMensagem)}</p>
                  <p className="truncate text-[13px] text-suave">
                    {c.meu ? "Você" : c.nomeAutor} · aberto em {dataHora(c.criadoEm)}
                    {c.atualizadoEm.getTime() - c.criadoEm.getTime() > 60_000 && ` · última atividade ${dataHora(c.atualizadoEm)}`}
                  </p>
                </div>
                <IconeSetaDireita className="flex-none text-suave" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
