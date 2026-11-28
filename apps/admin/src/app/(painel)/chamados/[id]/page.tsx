import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAcesso } from "@/lib/sessao";
import { codigoDoChamado, infoStatus, resumirAparelho, ROTULO_PAPEL_LOJA, ROTULO_TIPO_CHAMADO, tituloDoChamado } from "@/lib/chamados";
import { obterChamado } from "@/lib/chamados-dados";
import { formatarData } from "@/lib/leads";
import { Cabecalho } from "@/components/cabecalho";
import { Pill } from "@/components/pill";
import { FormResposta, MarcarComoLido, MudarStatus, Prints } from "../controles";

export const metadata = { title: "Chamado" };

export default async function ChamadoPage({ params }: { params: Promise<{ id: string }> }) {
  await exigirAcesso("chamados");
  const { id } = await params;
  const t = await obterChamado(id);
  if (!t) notFound();
  const info = infoStatus(t.status);
  const dados: [string, React.ReactNode][] = [
    ["Loja", <Link key="l" href={`/clientes/${t.tenant.clientId}`} className="underline underline-offset-2">{t.nomeLoja}</Link>],
    ["Pessoa", t.nomeAutor],
    ["E-mail", <a key="e" href={`mailto:${t.emailAutor}`} className="break-all underline underline-offset-2">{t.emailAutor}</a>],
    ["Papel na loja", ROTULO_PAPEL_LOJA[t.papelAutor] ?? t.papelAutor],
    ["Página em que estava", <code key="p" className="break-all rounded bg-linha px-1.5 py-0.5 text-[13px]">{t.pagina}</code>],
    ["Aparelho", resumirAparelho(t.userAgent)],
    ["Tamanho da tela", t.viewport ?? "—"],
    ["Aberto em", formatarData(t.criadoEm)],
  ];
  return (
    <>
      {t.lidoPelaEquipeEm === null && <MarcarComoLido id={t.id} />}
      <div>
        <Link href="/chamados" className="text-sm text-suave hover:underline">← Chamados</Link>
      </div>
      <Cabecalho titulo={tituloDoChamado(t.assunto, t.mensagens[0]?.texto ?? "")} subtitulo={`${codigoDoChamado(t.numero)} · ${ROTULO_TIPO_CHAMADO[t.tipo]}`}>
        <Pill tom={info.tom} className="h-8">{info.rotulo}</Pill>
        <MudarStatus key={t.status} id={t.id} status={t.status} />
      </Cabecalho>

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        <div className="flex min-w-0 flex-col gap-4 xl:flex-1">
          <ol className="flex flex-col gap-3" aria-label="Conversa">
            {t.mensagens.map((m) => {
              const equipe = m.autor === "EQUIPE";
              return (
                <li key={m.id} className={`flex ${equipe ? "justify-end" : ""}`}>
                  <div className={`flex min-w-0 max-w-[92%] flex-col gap-2 rounded-[20px] border-2 p-4 ${equipe ? "border-salvia-borda bg-salvia-claro" : "border-borda bg-white"}`}>
                    <p className="text-[13px] font-bold">{equipe ? `${m.nomeAutor} (equipe)` : m.nomeAutor} <span className="font-normal text-suave">· {formatarData(m.criadoEm)}</span></p>
                    <p className="whitespace-pre-wrap break-words">{m.texto}</p>
                    <Prints anexos={m.anexos} />
                  </div>
                </li>
              );
            })}
          </ol>
          <FormResposta id={t.id} statusAtual={t.status} />
        </div>

        <aside className="cartao flex flex-col gap-4 !rounded-3xl xl:w-[340px] xl:flex-none">
          <h2 className="text-[20px]">O que o app registrou</h2>
          <dl className="flex flex-col gap-3 text-[15px]">
            {dados.map(([k, v]) => (
              <div key={k}><dt className="text-[13px] font-semibold text-suave">{k}</dt><dd className="font-semibold">{v}</dd></div>
            ))}
          </dl>
          {t.userAgent && <p className="break-all text-[12px] text-suave">{t.userAgent}</p>}
        </aside>
      </div>
    </>
  );
}
