import type { Exigencia, TipoItem } from "./tipos";

// Resolve, na abertura da janela, quais itens do modelo valem nesta execução (PRD 09 "Aplicabilidade").
// Item por equipamento vira uma linha por equipamento ativo elegível; exclusão explícita vence inclusão;
// sem equipamento aplicável o item fica registrado como não aplicável, com o motivo, e sai do cálculo.
export type ItemDeModelo = {
  id: string;
  ordem: number;
  nome: string;
  titulo: string;
  instrucao?: string | null;
  tipo: TipoItem;
  exigencia: Exigencia;
  unidade?: string | null;
  casas: number;
  minimo?: string | null;
  maximo?: string | null;
  esperada?: boolean | null;
  opcoes: string[];
  opcoesAceitas: string[];
  revisaoHumana: boolean;
  fotoMin: number;
  fotoMax: number;
  fotoInstrucao?: string | null;
  aplicabilidade: "SETOR" | "EQUIPAMENTO";
  categoriaEquip?: string | null;
  excluiEquipamento: string[];
};

export type EquipamentoElegivel = { id: string; nome: string; categoria: string; ativo: boolean };

export type ItemCongelado = Omit<ItemDeModelo, "id" | "aplicabilidade" | "categoriaEquip" | "excluiEquipamento"> & {
  sourceItemId: string;
  equipmentId: string | null;
  equipamentoNome: string | null;
  aplicavel: boolean;
  motivoInaplicavel: string | null;
};

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const trocar = (t: string, equip: string) => t.replaceAll("{equipamento}", equip);

export function congelarItens(itens: ItemDeModelo[], equipamentosDoSetor: EquipamentoElegivel[]): ItemCongelado[] {
  const saida: Omit<ItemCongelado, "ordem">[] = [];
  const base = (i: ItemDeModelo) => ({
    sourceItemId: i.id,
    nome: i.nome,
    titulo: i.titulo,
    instrucao: i.instrucao ?? null,
    tipo: i.tipo,
    exigencia: i.exigencia,
    unidade: i.unidade ?? null,
    casas: i.casas,
    minimo: i.minimo ?? null,
    maximo: i.maximo ?? null,
    esperada: i.esperada ?? null,
    opcoes: i.opcoes,
    opcoesAceitas: i.opcoesAceitas,
    revisaoHumana: i.revisaoHumana,
    fotoMin: i.fotoMin,
    fotoMax: i.fotoMax,
    fotoInstrucao: i.fotoInstrucao ?? null,
  });
  for (const i of [...itens].sort((a, b) => a.ordem - b.ordem)) {
    if (i.aplicabilidade === "SETOR") {
      saida.push({ ...base(i), equipmentId: null, equipamentoNome: null, aplicavel: true, motivoInaplicavel: null });
      continue;
    }
    const categoria = semAcento(i.categoriaEquip ?? "");
    const elegiveis = equipamentosDoSetor.filter((e) => e.ativo && semAcento(e.categoria) === categoria && !i.excluiEquipamento.includes(e.id)).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
    if (elegiveis.length === 0) {
      saida.push({ ...base(i), equipmentId: null, equipamentoNome: null, aplicavel: false, motivoInaplicavel: `Nenhum equipamento ativo da categoria ${i.categoriaEquip} neste setor.` });
      continue;
    }
    for (const e of elegiveis) {
      saida.push({ ...base(i), nome: trocar(i.nome, e.nome), titulo: trocar(i.titulo, e.nome), equipmentId: e.id, equipamentoNome: e.nome, aplicavel: true, motivoInaplicavel: null });
    }
  }
  return saida.map((s, n) => ({ ...s, ordem: n + 1 }));
}
