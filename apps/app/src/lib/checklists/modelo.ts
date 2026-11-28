import { casasDe, compararDecimais, normalizarDecimal } from "./decimal";
import type { Exigencia, TipoItem } from "./tipos";

// Validação do modelo na publicação (PRD 09): cada erro aponta o campo, para a tela mostrar no lugar certo.
export type ItemEditavel = {
  nome: string;
  titulo: string;
  tipo: TipoItem;
  exigencia: Exigencia;
  unidade: string;
  casas: string;
  minimo: string;
  maximo: string;
  esperada: boolean | null;
  opcoes: string[];
  opcoesAceitas: string[];
  revisaoHumana: boolean;
  fotoMin: string;
  fotoMax: string;
  fotoInstrucao: string;
  aplicabilidade: "SETOR" | "EQUIPAMENTO";
  categoriaEquip: string;
};

export type ModeloEditavel = { nome: string; setorId: string; objetivo: string; itens: ItemEditavel[] };

import type { ErroDeCampo } from "@/lib/loja/erros";
export type { ErroDeCampo };

const inteiro = (t: string) => (/^\d+$/.test(t.trim()) ? Number(t.trim()) : null);

export function validarModelo(m: ModeloEditavel, categoriasValidas: readonly string[]): ErroDeCampo[] {
  const e: ErroDeCampo[] = [];
  const nome = m.nome.trim();
  if (nome.length < 3) e.push({ campo: "nome", mensagem: "Dê um nome com pelo menos 3 letras." });
  if (nome.length > 80) e.push({ campo: "nome", mensagem: "O nome pode ter até 80 letras." });
  if (!m.setorId) e.push({ campo: "setorId", mensagem: "Escolha o setor." });
  if (m.itens.length === 0) e.push({ campo: "itens", mensagem: "Adicione pelo menos um item." });
  m.itens.forEach((i, n) => {
    const c = (campo: string, mensagem: string) => e.push({ campo: `itens.${n}.${campo}`, mensagem });
    if (i.nome.trim().length < 2) c("nome", "Dê um nome curto ao item.");
    if (i.titulo.trim().length < 3) c("titulo", "Escreva a pergunta que a pessoa vai ver.");
    if (i.tipo === "NUMERO" || i.tipo === "CONTAGEM") {
      const casas = i.tipo === "NUMERO" ? inteiro(i.casas || "0") : 0;
      if (casas === null || casas > 6) c("casas", "Use de 0 a 6 casas decimais.");
      if (i.tipo === "NUMERO" && !i.unidade.trim()) c("unidade", "Informe a unidade, como °C ou kg.");
      const lim = (campo: "minimo" | "maximo") => {
        const v = i[campo].trim();
        if (!v) return null;
        const n = normalizarDecimal(v);
        if (n === null) c(campo, "Digite só o número. Pode usar vírgula.");
        else if (i.tipo === "CONTAGEM" && casasDe(n) > 0) c(campo, "Contagem usa número inteiro.");
        else if (casas !== null && casasDe(n) > casas) c(campo, `Use no máximo ${casas} ${casas === 1 ? "casa" : "casas"}.`);
        return n;
      };
      const min = lim("minimo");
      const max = lim("maximo");
      if (min !== null && max !== null && compararDecimais(min, max) > 0) c("minimo", "O mínimo não pode ser maior que o máximo.");
    }
    if (i.tipo === "ESCOLHA") {
      const ops = i.opcoes.map((o) => o.trim()).filter(Boolean);
      if (ops.length < 2) c("opcoes", "Informe pelo menos duas opções.");
      if (new Set(ops.map((o) => o.toLowerCase())).size !== ops.length) c("opcoes", "As opções não podem se repetir.");
      if (i.opcoesAceitas.length === 0) c("opcoesAceitas", "Marque quais opções são aceitáveis.");
      if (i.opcoesAceitas.some((o) => !ops.includes(o))) c("opcoesAceitas", "Só dá para aceitar opções que existem na lista.");
    }
    const fMin = inteiro(i.fotoMin || "0");
    const fMax = inteiro(i.fotoMax || "0");
    if (fMin === null || fMax === null) c("fotoMin", "Use números inteiros para a quantidade de fotos.");
    else {
      if (i.tipo === "FOTO" && fMin < 1) c("fotoMin", "Um item de foto precisa de pelo menos 1 foto.");
      if (fMin > fMax && !(fMax === 0 && fMin === 0)) c("fotoMin", "O mínimo de fotos não pode ser maior que o máximo.");
      if (fMax > 10) c("fotoMax", "O máximo é de 10 fotos por item.");
      if (fMax > 0 && fMin === 0 && i.tipo === "FOTO") c("fotoMin", "Um item de foto precisa de pelo menos 1 foto.");
    }
    if (i.aplicabilidade === "EQUIPAMENTO" && !categoriasValidas.some((cat) => cat.toLowerCase() === i.categoriaEquip.trim().toLowerCase())) c("categoriaEquip", "Escolha a categoria de equipamento.");
  });
  return e;
}

// Item novo do editor (e base dos modelos de demonstração/testes): obrigatório, sem regras além do tipo.
export function itemEditavelNovo(tipo: TipoItem = "SIM_NAO", extra: Partial<ItemEditavel> = {}): ItemEditavel {
  return {
    nome: "",
    titulo: "",
    tipo,
    exigencia: "OBRIGATORIO",
    unidade: "",
    casas: tipo === "NUMERO" ? "1" : "0",
    minimo: "",
    maximo: "",
    esperada: tipo === "SIM_NAO" ? true : null,
    opcoes: [],
    opcoesAceitas: [],
    revisaoHumana: false,
    fotoMin: tipo === "FOTO" ? "1" : "0",
    fotoMax: tipo === "FOTO" ? "3" : "0",
    fotoInstrucao: "",
    aplicabilidade: "SETOR",
    categoriaEquip: "",
    ...extra,
  };
}
