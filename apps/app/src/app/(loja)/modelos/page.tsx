import Link from "next/link";
import { exigirAcaoNaPagina } from "@/lib/loja";
import { listarModelos } from "@/lib/loja/modelos";
import { listarSetores } from "@/lib/loja/setores";
import { pode } from "@/lib/permissoes";
import { FUNDOS_SETOR, indice } from "@/lib/visual";
import { DialogoComBotao } from "@/components/dialogo";
import { FormAcao } from "@/components/form-acao";
import { IconeDoSetor, IconeLapis, IconeMais } from "@/components/icones";
import { arquivar, criar, duplicar } from "./actions";

export const metadata = { title: "Modelos de checklist" };

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export default async function ModelosPage({ searchParams }: { searchParams: Promise<{ q?: string; arquivados?: string }> }) {
  const ctx = await exigirAcaoNaPagina("modelos.ver", "CHECKLISTS");
  const { q = "", arquivados } = await searchParams;
  const [modelos, setores] = await Promise.all([listarModelos(ctx), listarSetores(ctx)]);
  const setoresGerenciaveis = setores.filter((s) => s.ativo && pode(ctx.ator, "checklist.publicar", { setorId: s.id }));
  const mostrarArquivados = arquivados === "1";
  const filtro = semAcento(q.trim());
  const visiveis = modelos.filter((m) => (mostrarArquivados ? true : m.estado === "ATIVO") && (!filtro || semAcento(`${m.nome} ${m.setor}`).includes(filtro)));
  const nArquivados = modelos.filter((m) => m.estado === "ARQUIVADO").length;
  const grupos = [...new Set(visiveis.map((m) => m.setor))].sort((a, b) => a.localeCompare(b, "pt-BR"));

  return (
    <>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-6">
        <div className="flex flex-col gap-0.5">
          <h1 className="titulo-pagina">Modelos de checklist</h1>
          <p className="text-suave">As listas que a equipe responde em cada turno.</p>
        </div>
        {setoresGerenciaveis.length > 0 && (
          <DialogoComBotao rotuloBotao="Novo checklist" titulo="Novo checklist" icone={<IconeMais />} className="btn-cta w-full lg:h-[52px] lg:w-auto lg:pl-[18px] lg:pr-[22px] lg:text-base">
            <FormAcao acao={criar} rotulo="Criar e montar os itens">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="modelo-nome" className="rotulo">Nome do checklist</label>
                <input id="modelo-nome" name="nome" required minLength={3} maxLength={80} placeholder="Ex.: Abertura da cozinha" autoFocus className="campo" />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="modelo-setor" className="rotulo">Setor</label>
                <select id="modelo-setor" name="setor" required defaultValue="" className="campo">
                  <option value="" disabled>Escolha o setor</option>
                  {setoresGerenciaveis.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
                </select>
              </div>
            </FormAcao>
          </DialogoComBotao>
        )}
      </div>

      <form role="search" className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <label htmlFor="busca-modelo" className="sr-only">Buscar checklist</label>
        <input id="busca-modelo" name="q" defaultValue={q} type="search" placeholder="Buscar por nome ou setor" className="campo lg:max-w-md" />
        {mostrarArquivados && <input type="hidden" name="arquivados" value="1" />}
        <button className="btn-sec lg:!h-14">Buscar</button>
        {nArquivados > 0 && (
          <Link href={mostrarArquivados ? `/modelos${q ? `?q=${encodeURIComponent(q)}` : ""}` : `/modelos?arquivados=1${q ? `&q=${encodeURIComponent(q)}` : ""}`} className="link-texto text-[15px]">
            {mostrarArquivados ? "Esconder arquivados" : `Mostrar arquivados (${nArquivados})`}
          </Link>
        )}
      </form>

      {visiveis.length === 0 && (
        <p className="cartao text-[15px]">
          {modelos.length === 0 ? "Nenhum checklist ainda. Toque em “Novo checklist” para montar o primeiro." : "Nenhum checklist com esse nome."}
        </p>
      )}

      {grupos.map((g) => {
        const lista = visiveis.filter((m) => m.setor === g);
        return (
          <section key={g} className="flex flex-col gap-2.5">
            <h2 className="flex items-center gap-2.5 text-[21px]">
              <span className={`flex h-9 w-9 flex-none items-center justify-center rounded-xl ${FUNDOS_SETOR[indice(g, FUNDOS_SETOR.length)]}`}><IconeDoSetor nome={g} tamanho={20} /></span>
              {g}
            </h2>
            <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:gap-4">
              {lista.map((m) => {
                const gerir = pode(ctx.ator, "checklist.publicar", { setorId: m.setorId });
                return (
                  <article key={m.id} className={`flex flex-col gap-3 rounded-[20px] border-2 border-borda bg-white p-4 ${m.estado === "ARQUIVADO" ? "opacity-70" : ""}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      {m.estado === "ARQUIVADO" ? <span className="pill pill-bege">Arquivado</span> : m.versaoPublicada ? <span className="pill pill-verde">Publicado · versão {m.versaoPublicada}</span> : <span className="pill pill-mel">Rascunho</span>}
                      {m.temRascunho && m.versaoPublicada && m.estado === "ATIVO" && <span className="pill pill-mel">Mudanças não publicadas</span>}
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <h3 className="text-[19px] leading-tight">{m.nome}</h3>
                      <p className="text-sm text-suave">
                        {plural(m.itens, "item", "itens")} · {m.agendas === 0 ? "nenhuma agenda usa" : `usado por ${plural(m.agendas, "agenda", "agendas")}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/modelos/${m.id}`} className="btn-leve"><IconeLapis tamanho={18} />{gerir && m.estado === "ATIVO" ? "Editar" : "Ver"}</Link>
                      {gerir && (
                        <form action={duplicar.bind(null, m.id)}>
                          <button className="btn-leve" aria-label={`Duplicar ${m.nome} como rascunho`}>Duplicar como rascunho</button>
                        </form>
                      )}
                      {gerir && m.estado === "ATIVO" && (
                        <DialogoComBotao rotuloBotao="Arquivar" titulo={`Arquivar ${m.nome}`} className="btn-leve" rotuloAria={`Arquivar ${m.nome}`}>
                          <FormAcao acao={arquivar.bind(null, m.id)} rotulo="Arquivar checklist" secundario className="space-y-3" limpar={false}>
                            <p className="text-[15px]">
                              {m.agendas > 0 ? <><strong>{plural(m.agendas, "agenda usa", "agendas usam")} este checklist.</strong> Elas deixam de abrir tarefas novas.</> : "Nenhuma agenda usa este checklist."}{" "}
                              O que já foi respondido continua guardado.
                            </p>
                          </FormAcao>
                        </DialogoComBotao>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}
