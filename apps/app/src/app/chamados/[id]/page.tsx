import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { FormResposta, MarcarLido, Prints } from "@/components/chamados";
import { IconeSeta2 } from "@/components/icones";
import { autorDoSuporte } from "@/lib/chamados/contexto";
import { codigoDoChamado, ROTULO_STATUS, ROTULO_TIPO, tituloDoChamado, type Status, type Tipo } from "@/lib/chamados/regras";
import { obterChamado } from "@/lib/chamados/servico";
import { CLASSE_STATUS, dataHora } from "@/lib/chamados/visual";
import { ROTULO_PAPEL } from "@/lib/permissoes";

export const metadata = { title: "Chamado de suporte" };
export const dynamic = "force-dynamic";

export default async function ChamadoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const autor = await autorDoSuporte();
  if (!autor) redirect("/");
  const t = await obterChamado(autor, id);
  // Chamado de outra pessoa (sem ser titular) ou de outra loja: a mesma tela de "não existe".
  if (!t) notFound();
  const status = t.status as Status;
  const primeira = t.mensagens[0];
  return (
    <>
      {t.naoLido && <MarcarLido id={t.id} />}
      <div className="flex flex-col gap-3 lg:max-w-3xl">
        <Link href="/chamados" className="link-texto -mb-1 gap-1 self-start text-[15px] no-underline"><IconeSeta2 tamanho={18} />Chamados de suporte</Link>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-bold text-suave">{codigoDoChamado(t.numero)}</span>
          <span className={`pill ${CLASSE_STATUS[status]}`}>{ROTULO_STATUS[status]}</span>
          <span className="pill pill-neutro">{ROTULO_TIPO[t.tipo as Tipo]}</span>
        </div>
        <h1 className="titulo-pagina !text-[26px] lg:!text-[30px]">{tituloDoChamado(t.assunto, primeira?.texto ?? "")}</h1>
        <p className="text-[14px] text-suave">
          Aberto em {dataHora(t.criadoEm)} por {t.meu ? "você" : `${t.nomeAutor} (${ROTULO_PAPEL[t.papelAutor]})`} · página <span className="font-semibold">{t.pagina}</span>
        </p>
      </div>

      <ol className="flex flex-col gap-3 lg:max-w-3xl" aria-label="Conversa">
        {t.mensagens.map((m) => {
          const equipe = m.autor === "EQUIPE";
          return (
            <li key={m.id} className={`flex gap-2.5 ${equipe ? "" : "flex-row-reverse"}`}>
              <Avatar nome={equipe ? "Panduno" : m.nomeAutor} tamanho={36} cor={equipe ? "bg-salvia" : undefined} className="mt-1" />
              <div className={`flex min-w-0 max-w-[88%] flex-col gap-2 rounded-[20px] border-2 p-3.5 ${equipe ? "border-salvia-borda bg-salvia-fundo" : "border-borda bg-white"}`}>
                <p className="text-[13px] font-bold">{equipe ? "Equipe Panduno" : m.nomeAutor} <span className="font-normal text-suave">· {dataHora(m.criadoEm)}</span></p>
                <p className="whitespace-pre-wrap break-words text-[16px]">{m.texto}</p>
                <Prints anexos={m.anexos} />
              </div>
            </li>
          );
        })}
      </ol>

      <div className="lg:max-w-3xl">
        {t.podeResponder ? (
          <FormResposta ticketId={t.id} reabre={status === "RESOLVIDO" || status === "RESPONDIDO"} />
        ) : (
          <p className="rounded-2xl bg-linha px-4 py-3 text-[15px]">Este chamado foi aberto por {t.nomeAutor}. Só quem abriu pode responder, mas você acompanha a conversa aqui.</p>
        )}
      </div>
    </>
  );
}
