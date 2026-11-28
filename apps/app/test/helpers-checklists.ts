// Apoio dos testes de checklist: uma loja pronta com titular (também revisor), gerente da Cozinha, dois colaboradores
// (Cozinha e Salão) e um segundo revisor, mais modelos e agendas publicados pelos serviços reais.
import { prisma } from "../src/lib/db";
import { aceitarConvite } from "../src/lib/convites";
import type { ContextoLoja } from "../src/lib/contexto";
import { criarSetor } from "../src/lib/loja/setores";
import { convidar, atualizarPessoa } from "../src/lib/loja/pessoas";
import { criarEquipamento } from "../src/lib/loja/equipamentos";
import { criarModelo, publicarModelo } from "../src/lib/loja/modelos";
import { criarAgenda, type EntradaAgenda } from "../src/lib/loja/agenda";
import { itemEditavelNovo } from "../src/lib/checklists/modelo";
import type { ModeloEditavel } from "../src/lib/checklists/modelo";
import { contextoDe, provisionarEAceitar } from "./helpers";

export async function pessoaNaLoja(ctxTitular: ContextoLoja, nome: string, papel: "GERENTE" | "COLABORADOR", setorIds: string[], revisor = false) {
  const email = `${nome.toLowerCase().replace(/\W/g, "")}-${ctxTitular.tenantId.slice(3, 9)}@exemplo.test`;
  const c = await convidar(ctxTitular, { nome, email, papel, revisor, setorIds });
  const { identityId } = await aceitarConvite(c.token!, { senha: "senha-de-teste-123" });
  return { identityId, ctx: await contextoDe(identityId, ctxTitular.tenantId) };
}

export async function lojaDeChecklists(rotulo = "C") {
  const base = await provisionarEAceitar(rotulo);
  let ctxTitular = await contextoDe(base.identityId, base.loja.tenantId);
  const cozinha = await criarSetor(ctxTitular, "Cozinha");
  const salao = await criarSetor(ctxTitular, "Salão");
  await prisma.tenantMembership.updateMany({ where: { tenantId: base.loja.tenantId, identityId: base.identityId }, data: { revisor: true } });
  await atualizarPessoa(ctxTitular, base.identityId, { setorIds: [] }).catch(() => {});
  ctxTitular = await contextoDe(base.identityId, base.loja.tenantId);
  const geladeira = await criarEquipamento(ctxTitular, { nome: "Geladeira 1", categoria: "Geladeira", sectorId: cozinha.id });
  const freezer = await criarEquipamento(ctxTitular, { nome: "Freezer horizontal", categoria: "Freezer", sectorId: cozinha.id });
  const carlos = await pessoaNaLoja(ctxTitular, "Carlos Lima", "COLABORADOR", [cozinha.id]);
  const marina = await pessoaNaLoja(ctxTitular, "Marina Reis", "COLABORADOR", [salao.id]);
  const bia = await pessoaNaLoja(ctxTitular, "Bia Revisora", "COLABORADOR", [cozinha.id, salao.id], true);
  const gerente = await pessoaNaLoja(ctxTitular, "Gil Gerente", "GERENTE", [cozinha.id]);
  return { base, tenantId: base.loja.tenantId, ctxTitular, cozinha, salao, geladeira, freezer, carlos, marina, bia, gerente };
}

export const modeloAbertura = (): ModeloEditavel => ({
  nome: "Abertura da cozinha",
  setorId: "",
  objetivo: "Conferir a cozinha antes de abrir.",
  itens: [
    itemEditavelNovo("SIM_NAO", { nome: "Bancadas limpas", titulo: "As bancadas estão limpas e higienizadas?" }),
    itemEditavelNovo("NUMERO", { nome: "{equipamento}: temperatura e foto", titulo: "Qual a temperatura da {equipamento}?", exigencia: "CRITICO", unidade: "°C", casas: "1", maximo: "5", fotoMin: "1", fotoMax: "2", fotoInstrucao: "Foto do visor", aplicabilidade: "EQUIPAMENTO", categoriaEquip: "Geladeira" }),
    itemEditavelNovo("CONTAGEM", { nome: "Caixas lacradas", titulo: "Quantas caixas lacradas há na praça?", minimo: "0" }),
    itemEditavelNovo("TEXTO", { nome: "Observações do turno", titulo: "Alguma observação?", exigencia: "OPCIONAL" }),
  ],
});

export async function publicarAbertura(ctx: ContextoLoja, setorId: string, modelo = modeloAbertura()) {
  const t = await criarModelo(ctx, { nome: modelo.nome, setorId });
  await publicarModelo(ctx, t.id, { ...modelo, setorId });
  return t;
}

export const agendaDiaria = (templateId: string, extra: Partial<EntradaAgenda> = {}): EntradaAgenda => ({
  templateId,
  recorrencia: "DIARIA",
  diasSemana: [],
  dataPontual: "",
  inicioHora: "07:00",
  prazoHora: "07:30",
  responsavelId: "",
  inicioVigencia: "2026-01-01",
  fimVigencia: "",
  ...extra,
});

export async function criarAgendaDiaria(ctx: ContextoLoja, templateId: string, extra: Partial<EntradaAgenda> = {}) {
  return criarAgenda(ctx, agendaDiaria(templateId, extra));
}
