import { notFound } from "next/navigation";
import { exigirModulo } from "@/lib/loja";
import { carregarExecucao } from "@/lib/loja/execucoes";
import { rotinasDeHoje } from "@/lib/loja/hoje";
import { nomesDe } from "@/lib/loja/escopo";
import { armazenamento } from "@/lib/storage";
import { limiteLegivel, valorLegivel } from "@/lib/checklists/formato";
import { dataNoFuso, diaRelativo, horaLocal, restante } from "@/lib/checklists/tempo";
import { enviadaComAtraso } from "@/lib/checklists/execucao";
import { Executar, type ItemCliente, type SaidaCliente } from "@/components/executar";
import { apagarFoto, assumir, enviar, salvar } from "./actions";

export const metadata = { title: "Executar checklist" };
export const dynamic = "force-dynamic";

export default async function ExecutarPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ item?: string }> }) {
  const ctx = await exigirModulo("CHECKLISTS");
  const { id } = await params;
  const { item } = await searchParams;
  const e = await carregarExecucao(ctx, id);
  if (!e) notFound();
  const agora = new Date();
  const nomes = await nomesDe(ctx, [e.assumidaPor, e.enviadoPor, e.responsavelId]);
  const url = (chave: string) => armazenamento().urlAssinada(ctx.tenantId, chave, 300);
  const itens: ItemCliente[] = await Promise.all(
    e.itens.filter((i) => i.aplicavel).map(async (i) => ({
      id: i.id,
      nome: i.nome,
      titulo: i.titulo,
      tipo: i.tipo,
      critico: i.critico,
      obrigatorio: i.obrigatorio,
      unidade: i.unidade,
      casas: i.casas,
      minimo: i.minimo,
      maximo: i.maximo,
      esperada: i.esperada,
      opcoes: i.opcoes,
      opcoesAceitas: i.opcoesAceitas,
      revisaoHumana: i.revisaoHumana,
      fotoMin: i.fotoMin,
      fotoMax: i.fotoMax,
      fotoInstrucao: i.fotoInstrucao,
      equipamentoNome: i.equipamentoNome,
      limite: limiteLegivel(i),
      versao: i.versaoResposta,
      resposta: i.resposta,
      observacao: i.observacao,
      resumoValor: valorLegivel(i, i.resposta, i.fotosAtivas.length),
      fotos: await Promise.all(i.fotosAtivas.map(async (f) => ({ id: f.id, url: await url(f.chave), exemplo: f.exemplo }))),
      pedido: i.pedidoAberto && (i.pedidoAberto.destinatarioId === ctx.ator.identityId || ctx.ator.papel !== "COLABORADOR") ? { instrucao: i.pedidoAberto.instrucao } : null,
      acao: i.acao ? { id: i.acao.id } : null,
    })),
  );
  const hoje = await rotinasDeHoje(ctx, { soMinhas: true, agora });
  const proxima = hoje.rotinas.find((r) => r.id !== e.id && ["PENDENTE", "PREVISTA", "EM_EXECUCAO"].includes(r.situacao));
  const falta = restante(e.prazoEm, agora);
  const turno = new Intl.DateTimeFormat("pt-BR", { timeZone: e.fuso, hour: "numeric", hourCycle: "h23" }).format(e.previstoEm);
  const h = Number(turno);
  const saida: SaidaCliente = {
    enviadoEm: e.enviadoEm ? horaLocal(e.enviadoEm, e.fuso) : null,
    atraso: enviadaComAtraso(e.enviadoEm, e.prazoEm),
    planos: e.itens.filter((i) => i.acao && i.critico).map((i) => ({ responsavel: "", prazo: "", id: i.acao!.id, titulo: `${i.equipamentoNome ?? i.nome} ${i.avaliacao.motivo === "ACIMA_DO_LIMITE" ? "acima do limite" : i.avaliacao.motivo === "ABAIXO_DO_LIMITE" ? "abaixo do limite" : "com falha"}`, marcou: valorLegivel(i, i.resposta), limite: limiteLegivel(i) })),
    proxima: proxima ? { nome: proxima.nome, quando: `${proxima.situacao === "PREVISTA" ? `Abre às ${horaLocal(proxima.previstoEm, proxima.fuso)}` : "Pode começar"} · até ${horaLocal(proxima.prazoEm, proxima.fuso)}` } : null,
  };
  const acoes = await ctx.db.action.findMany({ where: { executionId: e.id } });
  const nomesAcao = await nomesDe(ctx, acoes.map((a) => a.responsavelId));
  for (const p of saida.planos) {
    const a = acoes.find((x) => x.id === p.id);
    if (!a) continue;
    p.responsavel = a.responsavelId === ctx.ator.identityId ? "Você" : (nomesAcao.get(a.responsavelId) ?? "");
    p.prazo = dataNoFuso(a.prazoEm, e.fuso) === dataNoFuso(agora, e.fuso) ? `Hoje, até ${horaLocal(a.prazoEm, e.fuso)}` : `${diaRelativo(a.prazoEm, agora, e.fuso)}, ${horaLocal(a.prazoEm, e.fuso)}`;
  }
  return (
    <Executar
      id={e.id}
      nome={e.nomeModelo ?? "Checklist"}
      versaoModelo={e.versaoModelo}
      setor={e.setor}
      turno={h < 12 ? "turno da manhã" : h < 18 ? "turno da tarde" : "turno da noite"}
      estado={e.estado}
      prazo={`${diaRelativo(e.prazoEm, agora, e.fuso) === "hoje" ? "" : `${diaRelativo(e.prazoEm, agora, e.fuso)} `}${horaLocal(e.prazoEm, e.fuso)}`}
      falta={falta.vencido ? `Venceu há ${falta.texto.replace("Venceu há ", "")}` : falta.texto.toLowerCase()}
      vencida={falta.vencido}
      sou={ctx.ator.identityId}
      assumidaPor={e.assumidaPor}
      assumidaPorNome={e.assumidaPor ? (nomes.get(e.assumidaPor) ?? "outra pessoa") : null}
      itens={itens}
      passoInicial={item ? Number(item) - 1 : undefined}
      saida={saida}
      acoes={{ assumir, salvar, enviar, apagarFoto }}
    />
  );
}
