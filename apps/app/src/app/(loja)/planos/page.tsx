import Link from "next/link";
import { exigirAcaoNaPagina } from "@/lib/loja";
import { itensParaAbrirPlano, listarAcoes, pessoasDoSetor, type AcaoView } from "@/lib/loja/acoes";
import { carregarExecucao } from "@/lib/loja/execucoes";
import { dataNoFuso, diaRelativo, horaLocal, restante } from "@/lib/checklists/tempo";
import { limiteLegivel, valorLegivel } from "@/lib/checklists/formato";
import { acaoAtrasada, podeConferir } from "@/lib/checklists/acao";
import { fusoDaLoja } from "@/lib/loja/escopo";
import { armazenamento } from "@/lib/storage";
import { pode } from "@/lib/permissoes";
import { DialogoComBotao } from "@/components/dialogo";
import { FormAcao } from "@/components/form-acao";
import { IconeMais } from "@/components/icones";
import { Conferir, EnviarProva, Iniciar, LinkPessoas, Prova } from "@/components/painel-plano";
import { abrir, devolver, enviarProva, iniciar, reatribuir, verificar } from "./actions";

export const metadata = { title: "Planos de ação" };
export const dynamic = "force-dynamic";

type Aba = "abertos" | "conferir" | "concluidos";
const prazoCurto = (d: Date, f: string, agora: Date) => (dataNoFuso(d, f) === dataNoFuso(agora, f) ? `Hoje, até ${horaLocal(d, f)}` : new Intl.DateTimeFormat("pt-BR", { timeZone: f, weekday: "long", day: "numeric", month: "numeric" }).format(d).replace(/^./, (c) => c.toUpperCase()).replace("-feira", ""));

function Estado({ a, agora }: { a: AcaoView; agora: Date }) {
  if (a.estado === "VERIFICADA") return <span className="pill bg-salvia-borda text-salvia-texto">Correção verificada</span>;
  if (acaoAtrasada(a.estado, a.prazoEm, agora)) return <span className="pill pill-vermelho">Atrasada</span>;
  if (a.estado === "AGUARDANDO_CONFERENCIA") return <span className="pill pill-rosa">Prova enviada · falta conferir</span>;
  if (a.estado === "EM_ANDAMENTO") return <span className="pill pill-mel">Em andamento</span>;
  return <span className="pill pill-mel">Aguardando a prova</span>;
}

export default async function PlanosPage({ searchParams }: { searchParams: Promise<{ p?: string; aba?: string }> }) {
  const ctx = await exigirAcaoNaPagina("planos.ver", "CHECKLISTS");
  const { p, aba: abaQ } = await searchParams;
  const aba: Aba = abaQ === "conferir" || abaQ === "concluidos" ? abaQ : "abertos";
  const agora = new Date();
  const fuso = await fusoDaLoja(ctx);
  const todas = await listarAcoes(ctx);
  const ordem = (a: AcaoView) => (a.critica ? 0 : 2) + (acaoAtrasada(a.estado, a.prazoEm, agora) ? -1 : 0);
  const abertas = todas.filter((a) => a.estado !== "VERIFICADA").sort((x, y) => ordem(x) - ordem(y) || x.prazoEm.getTime() - y.prazoEm.getTime());
  const conferir = abertas.filter((a) => a.estado === "AGUARDANDO_CONFERENCIA");
  const concluidos = todas.filter((a) => a.estado === "VERIFICADA").sort((x, y) => (y.verificadaEm?.getTime() ?? 0) - (x.verificadaEm?.getTime() ?? 0));
  const lista = aba === "abertos" ? abertas : aba === "conferir" ? conferir : concluidos;
  const sel = todas.find((a) => a.id === p) ?? (p ? undefined : lista[0]);

  const podeAbrir = pode(ctx.ator, "turno.supervisionar") || ctx.ator.revisor;
  const opcoes = podeAbrir ? await itensParaAbrirPlano(ctx) : [];
  const pessoas: Record<string, { id: string; nome: string }[]> = {};
  for (const o of opcoes) pessoas[o.setorId] = await pessoasDoSetor(ctx, o.setorId);
  const mais = opcoes.length > 0 && (
    <DialogoComBotao rotuloBotao="Abrir um plano de ação" titulo="Abrir um plano de ação" icone={<IconeMais />} className="btn-sec w-full lg:h-[52px] lg:w-auto lg:px-[22px]">
      <FormAcao acao={abrir} rotulo="Abrir plano de ação">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="pl-alvo" className="rotulo">Qual item teve o problema?</label>
          <select id="pl-alvo" name="alvo" required defaultValue="" className="campo">
            <option value="" disabled>Escolha a rotina e o item</option>
            {opcoes.map((o) => <optgroup key={o.id} label={o.rotulo}>{o.itens.map((i) => <option key={i.id} value={`${o.id}|${i.id}`}>{i.nome}</option>)}</optgroup>)}
          </select>
        </div>
        <div className="flex flex-col gap-1.5"><label htmlFor="pl-prob" className="rotulo">O que aconteceu?</label><input id="pl-prob" name="problema" required minLength={5} maxLength={200} className="campo" placeholder="Ex.: A porta do expositor não fecha" /></div>
        <div className="flex flex-col gap-1.5"><label htmlFor="pl-causa" className="rotulo">Causa conhecida <span className="font-normal text-suave">(opcional)</span></label><input id="pl-causa" name="causa" maxLength={200} className="campo" /></div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="pl-resp" className="rotulo">Quem vai resolver</label>
          <select id="pl-resp" name="responsavelId" required defaultValue="" className="campo">
            <option value="" disabled>Escolha a pessoa</option>
            {[...new Map(Object.values(pessoas).flat().map((x) => [x.id, x])).values()].map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
          <p className="text-[13px] text-suave">Só vale pessoa do setor da rotina.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5"><label htmlFor="pl-d" className="rotulo">Prazo: dia</label><input id="pl-d" type="date" name="prazoData" required defaultValue={dataNoFuso(new Date(agora.getTime() + 86_400_000), fuso)} className="campo" /></div>
          <div className="flex flex-col gap-1.5"><label htmlFor="pl-h" className="rotulo">até</label><input id="pl-h" type="time" name="prazoHora" required defaultValue="18:00" className="campo" /></div>
        </div>
        <input type="hidden" name="fuso" value={fusoComOffset(fuso)} />
      </FormAcao>
    </DialogoComBotao>
  );

  const abas = (
    <nav aria-label="Planos de ação" className="-mx-5 flex gap-2 overflow-x-auto px-5 lg:mx-0 lg:px-0">
      {([["abertos", `Abertos · ${abertas.length}`], ["conferir", `Para conferir · ${conferir.length}`], ["concluidos", "Concluídos"]] as const).map(([v, r]) => (
        <Link key={v} href={v === "abertos" ? "/planos" : `/planos?aba=${v}`} aria-current={aba === v ? "page" : undefined} className={`inline-flex h-11 flex-none items-center rounded-full border-2 px-[18px] text-[15px] font-bold ${aba === v ? "border-espresso bg-espresso text-marfim" : "border-tracejado bg-white"}`}>{r}</Link>
      ))}
    </nav>
  );

  const card = (a: AcaoView) => {
    const ativo = sel?.id === a.id;
    const aguardando = a.estado === "AGUARDANDO_CONFERENCIA";
    const conferivel = aguardando && podeConferir({ responsavelId: a.responsavelId, corretorId: a.corretorId }, { identityId: ctx.ator.identityId, revisor: ctx.ator.revisor }).ok;
    return (
      <Link key={a.id} href={`/planos?p=${a.id}${aba !== "abertos" ? `&aba=${aba}` : ""}`} aria-current={ativo ? "true" : undefined} className={`flex flex-col gap-2.5 rounded-3xl border-2 bg-white p-4 ${ativo ? "lg:border-[3px] lg:border-espresso" : a.critica && a.estado !== "VERIFICADA" ? "border-alerta-borda" : "border-borda"}`}>
        <div className="flex flex-wrap gap-2">{a.critica && <span className="rounded-full bg-alerta px-3 py-1 text-[13px] font-bold text-white">Crítico</span>}<Estado a={a} agora={agora} /></div>
        <span className="font-titulo text-[22px] font-semibold leading-tight">{a.titulo}</span>
        <span className="text-[14px] text-suave">{a.automatica ? "Aberto sozinho" : `Aberto por ${a.abertaPorNome}`} {diaRelativo(a.criadaEm, agora, fuso)}{a.automatica ? ` às ${horaLocal(a.criadaEm, fuso)}` : ""} · {a.nomeModelo}</span>
        <div className="grid grid-cols-2 gap-3 border-t-2 border-linha pt-2.5 text-[14px]">
          <span className="flex flex-col"><span className="text-suave">Responsável</span><span className="font-bold">{a.responsavelNome}</span></span>
          <span className="flex flex-col"><span className="text-suave">Prazo</span><span className="font-bold">{prazoCurto(a.prazoEm, fuso, agora)}</span></span>
        </div>
        {conferivel && <span className="btn-cta mt-1 w-full lg:hidden">Conferir a prova</span>}
      </Link>
    );
  };

  let detalhe: React.ReactNode = null;
  if (sel) {
    const a = sel;
    const eu = ctx.ator.identityId;
    const souResponsavel = a.responsavelId === eu;
    const aberta = a.estado === "ABERTA" || a.estado === "EM_ANDAMENTO";
    const ex = await carregarExecucao(ctx, a.execucaoId);
    const item = ex?.itens.find((i) => i.id === a.itemId);
    const marcou = item ? valorLegivel(item, item.resposta) : "";
    const limite = item ? limiteLegivel(item) : null;
    const conf = a.estado === "AGUARDANDO_CONFERENCIA" ? podeConferir({ responsavelId: a.responsavelId, corretorId: a.corretorId }, { identityId: eu, revisor: ctx.ator.revisor && pode(ctx.ator, "revisao.conferir", { setorId: a.setorId }) }) : null;
    const prova = [...a.provas].filter((x) => x.usada).at(-1);
    const urlProva = prova ? await armazenamento().urlAssinada(ctx.tenantId, prova.chave, 300) : null;
    const falta = restante(a.prazoEm, agora);
    const original = item && item.avaliacao.veredito === "FAILED";
    const gerente = pode(ctx.ator, "planos.abrir", { setorId: a.setorId });
    const equipe = gerente ? await pessoasDoSetor(ctx, a.setorId) : [];
    detalhe = (
      <section className="flex min-w-0 flex-col gap-4 lg:rounded-[28px] lg:border-2 lg:border-borda lg:bg-white lg:p-6" aria-label={`Plano: ${a.titulo}`}>
        <Link href="/planos" className="link-texto -mb-2 self-start text-[15px] no-underline lg:hidden">← Planos de ação</Link>
        <div className="flex flex-wrap gap-2">{a.critica && <span className="rounded-full bg-alerta px-3 py-1 text-[13px] font-bold text-white">Crítico</span>}<Estado a={a} agora={agora} />{a.automatica && <span className="pill pill-bege">Aberto sozinho pelo Panduno</span>}</div>
        <h2 className="text-[30px] leading-tight">{a.titulo}</h2>
        <p className="text-[16px] text-suave">{a.nomeModelo}, {diaRelativo(a.criadaEm, agora, fuso)} às {horaLocal(a.criadaEm, fuso)}. {souResponsavel && item ? `Você marcou ${marcou}` : `Marcou ${marcou}`}{limite ? ` e o limite é ${limite}` : ""}. {a.problema && !item ? a.problema : ""}</p>
        {!a.automatica && <p className="text-[15px]">{a.problema}{a.causa ? ` Causa conhecida: ${a.causa}` : ""}</p>}
        <dl className="grid gap-3 rounded-3xl border-2 border-borda bg-white px-4 py-1 lg:grid-cols-3 lg:gap-3 lg:border-0 lg:p-0">
          <div className="flex items-center justify-between border-b-2 border-linha py-3.5 lg:flex-col lg:items-start lg:rounded-2xl lg:border-0 lg:bg-creme lg:px-4 lg:py-3"><dt className="text-[15px] text-suave">Responsável</dt><dd className="font-bold">{souResponsavel ? "Você" : a.responsavelNome}</dd></div>
          <div className="flex items-center justify-between gap-2 border-b-2 border-linha py-3.5 lg:flex-col lg:items-start lg:rounded-2xl lg:border-0 lg:bg-creme lg:px-4 lg:py-3"><dt className="text-[15px] text-suave">Prazo</dt><dd className="flex items-center gap-2 font-bold">{prazoCurto(a.prazoEm, fuso, agora)}{a.estado !== "VERIFICADA" && !falta.vencido && falta.minutos < 120 && <span className="pill pill-mel">{falta.texto}</span>}{a.estado !== "VERIFICADA" && falta.vencido && <span className="pill pill-vermelho">{falta.texto}</span>}</dd></div>
          <div className="flex items-center justify-between py-3.5 lg:flex-col lg:items-start lg:rounded-2xl lg:bg-creme lg:px-4 lg:py-3"><dt className="text-[15px] text-suave">Quem confere</dt><dd className="font-bold">{a.verificadaPor ? "Conferido" : a.quemConfere === "Falta outro revisor" ? a.quemConfere : a.quemConfere.split(" ou ").map((n) => (n === ctx.nomeUsuario ? "Você" : n)).join(" ou ")}</dd></div>
        </dl>

        {aberta && souResponsavel && (
          <div className="flex flex-col gap-3">
            {a.estado === "ABERTA" && <Iniciar id={a.id} versao={a.versao} iniciar={iniciar} />}
            <EnviarProva id={a.id} versao={a.versao} enviar={enviarProva} instrucao={`Corrija o problema${item?.equipamentoNome ? ` da ${item.equipamentoNome}` : ""} e mande uma foto nova do mesmo equipamento como prova.`} />
          </div>
        )}
        {aberta && !souResponsavel && <p className="rounded-2xl bg-mel-claro p-4 text-[15px]">Aguardando a prova de {a.responsavelNome}. Quem corrige é o responsável; você confere quando ela chegar.</p>}

        {a.estado === "AGUARDANDO_CONFERENCIA" && (
          <>
            <section className="flex flex-col gap-3 rounded-3xl border-2 border-borda bg-white p-4" aria-label="Prova enviada">
              <h3 className="text-[22px]">Prova enviada</h3>
              {urlProva && prova && <Prova f={{ id: prova.id, url: urlProva, exemplo: prova.exemplo, legenda: `Enviada por ${a.corretorNome ?? a.responsavelNome} às ${horaLocal(prova.enviadoEm, fuso)}, ${prova.enviadoEm <= a.prazoEm ? "dentro do prazo" : "depois do prazo"}` }} />}
              {a.intervencao && <p className="text-[15px]"><strong>{(a.corretorNome ?? a.responsavelNome).split(" ")[0]} escreveu:</strong> {a.intervencao}</p>}
            </section>
            {conf?.ok ? <Conferir id={a.id} versao={a.versao} nomeResponsavel={a.responsavelNome} verificar={verificar} devolver={devolver} /> : (
              <div className="flex flex-col gap-2 rounded-2xl bg-mel-claro p-4 text-[15px]" role="status">
                {a.falhaOutroRevisor ? <><strong>Falta outro revisor.</strong><span>Quem corrigiu e o responsável não podem conferir. O plano fica em conferência até outra pessoa com permissão de revisão estar na loja.</span><LinkPessoas /></> : <span>{conf && !conf.ok ? conf.motivo : ""}</span>}
              </div>
            )}
          </>
        )}

        {a.estado === "VERIFICADA" && (
          <section className="flex flex-col gap-2 rounded-3xl bg-salvia-claro p-4" aria-label="Correção verificada">
            <h3 className="text-[22px]">Correção verificada</h3>
            <p className="text-[15px]">Conferida por {a.verificadaPor === eu ? "você" : "outra pessoa"} em {a.verificadaEm ? `${diaRelativo(a.verificadaEm, agora, fuso)} às ${horaLocal(a.verificadaEm, fuso)}` : ""}. {original && <>O resultado original da rotina ({marcou}, falha crítica) continua registrado e a nota da rotina não mudou.</>}</p>
            {urlProva && prova && <Prova f={{ id: prova.id, url: urlProva, exemplo: prova.exemplo, legenda: `Prova enviada por ${a.corretorNome} às ${horaLocal(prova.enviadoEm, fuso)}` }} />}
          </section>
        )}

        {gerente && a.estado !== "VERIFICADA" && equipe.length > 0 && (
          <DialogoComBotao rotuloBotao="Trocar o responsável" titulo="Trocar o responsável" className="link-texto self-start text-[15px]">
            <FormAcao acao={reatribuir.bind(null, a.id)} rotulo="Trocar responsável">
              <div className="flex flex-col gap-1.5"><label htmlFor="rt-resp" className="rotulo">Nova pessoa</label><select id="rt-resp" name="responsavelId" required defaultValue="" className="campo"><option value="" disabled>Escolha</option>{equipe.filter((x) => x.id !== a.responsavelId).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></div>
              <div className="flex flex-col gap-1.5"><label htmlFor="rt-mot" className="rotulo">Motivo</label><input id="rt-mot" name="motivo" required minLength={5} className="campo" /></div>
            </FormAcao>
          </DialogoComBotao>
        )}

        <section aria-label="Histórico" className="flex flex-col gap-3">
          <h3 className="text-[22px]">Histórico</h3>
          <ol className="flex flex-col rounded-3xl border-2 border-borda bg-white px-4 lg:border-0 lg:px-0">
            {a.historico.map((h, n) => (
              <li key={n} className="grid grid-cols-[48px_1fr] gap-2 border-b-2 border-linha py-3.5 last:border-b-0">
                <span className="text-[14px] font-bold text-suave">{horaLocal(h.em, fuso)}</span>
                <span className="flex flex-col"><span className="font-bold">{h.titulo}</span><span className="text-[14px] text-suave">{h.detalhe}</span></span>
              </li>
            ))}
          </ol>
          <p className="text-[14px] text-suave">Nada é apagado: fotos, pedidos e decisões ficam aqui.</p>
        </section>
      </section>
    );
  }

  return (
    <>
      <div className={`flex-col gap-4 lg:flex lg:flex-row lg:items-start lg:justify-between lg:gap-6 ${p ? "hidden" : "flex"}`}>
        <div className="flex flex-col gap-0.5"><h1 className="titulo-pagina">Planos de ação</h1><p className="text-suave">Cada correção tem um responsável, um prazo e uma prova.</p></div>
        <div className="hidden lg:block">{mais}</div>
      </div>
      <div className={p ? "hidden lg:block" : ""}>{abas}</div>
      {lista.length === 0 ? (
        <p className="cartao text-[15px]">{aba === "concluidos" ? "Nenhum plano concluído ainda." : aba === "conferir" ? "Nenhuma prova esperando conferência." : "Nenhum plano de ação aberto. Quando um item crítico falhar, o plano abre sozinho."}</p>
      ) : (
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start lg:gap-5">
          <div className={`flex flex-col gap-3 ${p ? "hidden lg:flex" : ""}`}>{lista.map(card)}</div>
          <div className={p ? "" : "hidden lg:block"}>{detalhe}</div>
        </div>
      )}
      <div className={`lg:hidden ${p ? "hidden" : ""}`}>{mais}</div>
    </>
  );
}

// "-03:00": o deslocamento da loja no instante, para montar o prazo digitado em horário local.
function fusoComOffset(fuso: string): string {
  const partes = new Intl.DateTimeFormat("en-US", { timeZone: fuso, timeZoneName: "longOffset" }).formatToParts(new Date());
  const v = partes.find((x) => x.type === "timeZoneName")?.value ?? "GMT-03:00";
  return v === "GMT" ? "+00:00" : v.replace("GMT", "");
}
