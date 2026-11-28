import { exigirAcaoNaPagina } from "@/lib/loja";
import { listarAgendas, regraDe, previaDaAgenda } from "@/lib/loja/agenda";
import { listarModelos } from "@/lib/loja/modelos";
import { fusoDaLoja, nomesDe } from "@/lib/loja/escopo";
import { pode } from "@/lib/permissoes";
import { diaCurto, horaLocal, dataNoFuso } from "@/lib/checklists/tempo";
import { FUNDOS_SETOR, indice } from "@/lib/visual";
import { DialogoComBotao } from "@/components/dialogo";
import { FormAcao } from "@/components/form-acao";
import { FormAgenda } from "@/components/form-agenda";
import { IconeDoSetor, IconeMais } from "@/components/icones";
import { alternar, atualizar, criar, excecao, tirarExcecao } from "./actions";

export const metadata = { title: "Agenda" };

const NOMES_DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const dataBR = (d: string) => d.split("-").reverse().join("/");

export default async function AgendaPage() {
  const ctx = await exigirAcaoNaPagina("agenda.ver", "CHECKLISTS");
  const [agendas, modelos, fuso] = await Promise.all([listarAgendas(ctx), listarModelos(ctx), fusoDaLoja(ctx)]);
  const publicados = modelos.filter((m) => m.estado === "ATIVO" && m.versaoPublicada && pode(ctx.ator, "checklist.publicar", { setorId: m.setorId }));
  const membros = await ctx.db.sectorMember.findMany({ where: { sectorId: { in: [...new Set(modelos.map((m) => m.setorId))] } } });
  const nomes = await nomesDe(ctx, [...membros.map((m) => m.identityId), ...agendas.map((a) => a.responsavelId)]);
  const pessoasPorSetor: Record<string, { id: string; nome: string }[]> = {};
  for (const m of membros) if (nomes.has(m.identityId)) (pessoasPorSetor[m.sectorId] ??= []).push({ id: m.identityId, nome: nomes.get(m.identityId)! });
  for (const l of Object.values(pessoasPorSetor)) l.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const hoje = dataNoFuso(new Date(), fuso);
  const modelosForm = publicados.map((m) => ({ id: m.id, nome: m.nome, setorId: m.setorId, setor: m.setor }));
  const grupos = [...new Set(agendas.map((a) => a.setor))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const quando = (a: (typeof agendas)[number]) =>
    a.recorrencia === "DIARIA" ? "Todo dia" : a.recorrencia === "PONTUAL" ? `Uma vez, em ${dataBR(a.dataPontual ?? "")}` : a.diasSemana.map((d) => NOMES_DIAS[d]).join(", ");

  return (
    <>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-6">
        <div className="flex flex-col gap-0.5">
          <h1 className="titulo-pagina">Agenda</h1>
          <p className="text-suave">Quando cada checklist abre, até quando vale e quem faz.</p>
        </div>
        {publicados.length > 0 && (
          <DialogoComBotao rotuloBotao="Nova agenda" titulo="Nova agenda" icone={<IconeMais />} className="btn-cta w-full lg:h-[52px] lg:w-auto lg:pl-[18px] lg:pr-[22px] lg:text-base">
            <FormAgenda acao={criar} rotulo="Salvar agenda" modelos={modelosForm} pessoasPorSetor={pessoasPorSetor} fuso={fuso} inicial={{ recorrencia: "DIARIA", diasSemana: [], dataPontual: "", inicioHora: "07:00", prazoHora: "07:30", responsavelId: "", inicioVigencia: hoje, fimVigencia: "" }} />
          </DialogoComBotao>
        )}
      </div>

      {publicados.length === 0 && <p className="cartao text-[15px]">Para criar uma agenda, publique antes um checklist em “Modelos de checklist”: rascunho não gera tarefa.</p>}
      {agendas.length === 0 && publicados.length > 0 && <p className="cartao text-[15px]">Nenhuma agenda ainda. Toque em “Nova agenda” para escolher quando um checklist abre.</p>}

      {grupos.map((g) => (
        <section key={g} className="flex flex-col gap-2.5">
          <h2 className="flex items-center gap-2.5 text-[21px]">
            <span className={`flex h-9 w-9 flex-none items-center justify-center rounded-xl ${FUNDOS_SETOR[indice(g, FUNDOS_SETOR.length)]}`}><IconeDoSetor nome={g} tamanho={20} /></span>
            {g}
          </h2>
          <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:gap-4">
            {agendas.filter((a) => a.setor === g).map((a) => {
              const gerir = pode(ctx.ator, "checklist.publicar", { setorId: a.setorId });
              const proximas = a.ativa && !a.arquivada ? previaDaAgenda(regraDe(a), new Date(), 3) : [];
              const virada = a.prazoHora <= a.inicioHora;
              return (
                <article key={a.id} className={`flex flex-col gap-3 rounded-[20px] border-2 border-borda bg-white p-4 ${a.ativa && !a.arquivada ? "" : "opacity-75"}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    {a.arquivada ? <span className="pill pill-bege">Checklist arquivado</span> : a.ativa ? <span className="pill pill-verde">Ativa</span> : <span className="pill pill-mel">Pausada</span>}
                    {a.excecoes.length > 0 && <span className="pill pill-bege">{a.excecoes.length} {a.excecoes.length === 1 ? "exceção" : "exceções"}</span>}
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <h3 className="text-[19px] leading-tight">{a.modelo}</h3>
                    <p className="text-[15px]">{quando(a)} · {a.inicioHora} até {a.prazoHora}{virada ? " (dia seguinte)" : ""}</p>
                    <p className="text-sm text-suave">{a.responsavelId ? `Responsável: ${nomes.get(a.responsavelId) ?? "pessoa que saiu da loja"}` : `Equipe do ${a.setor} toda`}</p>
                  </div>
                  {proximas.length > 0 && (
                    <ul className="flex flex-col gap-0.5 rounded-xl bg-creme p-3 text-[14px]">
                      <li className="font-semibold text-suave">Próximas</li>
                      {proximas.map((o) => <li key={o.inicio.toISOString()}>{diaCurto(o.inicio, a.fuso)} · {horaLocal(o.inicio, a.fuso)} até {horaLocal(o.prazo, a.fuso)}</li>)}
                    </ul>
                  )}
                  {gerir && (
                    <div className="flex flex-wrap gap-2">
                      {!a.arquivada && (
                        <DialogoComBotao rotuloBotao="Editar" titulo={`Agenda de ${a.modelo}`} className="btn-leve" rotuloAria={`Editar a agenda de ${a.modelo}`}>
                          <FormAgenda
                            acao={atualizar.bind(null, a.id)}
                            rotulo="Salvar mudanças"
                            modelos={[{ id: a.templateId, nome: a.modelo, setorId: a.setorId, setor: a.setor }]}
                            pessoasPorSetor={pessoasPorSetor}
                            fuso={a.fuso}
                            travarModelo
                            inicial={{ templateId: a.templateId, recorrencia: a.recorrencia, diasSemana: a.diasSemana, dataPontual: a.dataPontual ?? "", inicioHora: a.inicioHora, prazoHora: a.prazoHora, responsavelId: a.responsavelId ?? "", inicioVigencia: a.inicioVigencia, fimVigencia: a.fimVigencia ?? "", excecoes: a.excecoes.map((x) => x.data) }}
                          />
                        </DialogoComBotao>
                      )}
                      {!a.arquivada && (
                        <DialogoComBotao rotuloBotao="Datas puladas" titulo="Datas em que não abre" className="btn-leve" rotuloAria={`Exceções da agenda de ${a.modelo}`}>
                          <div className="flex flex-col gap-4">
                            {a.excecoes.length === 0 ? <p className="text-[15px] text-suave">Nenhuma data pulada. Use para feriados e folgas.</p> : (
                              <ul className="flex flex-col rounded-2xl border-2 border-borda bg-white px-3">
                                {a.excecoes.map((x) => (
                                  <li key={x.id} className="flex min-h-12 items-center justify-between gap-2 border-b-2 border-linha last:border-b-0">
                                    <span className="text-[15px]"><strong>{dataBR(x.data)}</strong>{x.motivo ? ` · ${x.motivo}` : ""}</span>
                                    <form action={tirarExcecao.bind(null, a.id, x.id)}><button className="link-texto text-sm">Voltar a abrir</button></form>
                                  </li>
                                ))}
                              </ul>
                            )}
                            <FormAcao acao={excecao.bind(null, a.id)} rotulo="Pular essa data">
                              <div className="flex flex-col gap-1.5">
                                <label htmlFor={`ex-${a.id}`} className="rotulo">Data</label>
                                <input id={`ex-${a.id}`} type="date" name="data" required className="campo" />
                              </div>
                              <div className="flex flex-col gap-1.5">
                                <label htmlFor={`exm-${a.id}`} className="rotulo">Motivo <span className="font-normal text-suave">(opcional)</span></label>
                                <input id={`exm-${a.id}`} name="motivo" maxLength={120} placeholder="Ex.: feriado" className="campo" />
                              </div>
                            </FormAcao>
                          </div>
                        </DialogoComBotao>
                      )}
                      {!a.arquivada && (
                        <form action={alternar.bind(null, a.id)}><button className="btn-leve">{a.ativa ? "Pausar" : "Retomar"}</button></form>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
