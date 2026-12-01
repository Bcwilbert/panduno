// Regras puras da configuração de IA (validação e histórico). Nada aqui toca banco nem rede: a ação do servidor
// resolve a sessão, lê o estado atual e grava; estas funções decidem o que vale e o que vai para o histórico.
import { combinacaoValida, fornecedorPorId, modeloDe } from "./catalogo";

export type LojaHabilitada = { tenantId: string; desde: string };

export type ConfigAtual = {
  ligada: boolean;
  fornecedor: string | null;
  modelo: string | null;
  temChave: boolean;
  tetoLevantamentoCentavos: number | null;
  tetoMensalCentavos: number | null;
  lojas: LojaHabilitada[];
};

export type EntradaConfig = {
  fornecedor: string;
  modelo: string;
  chave: string;
  ligada: boolean;
  // tenantIds marcados no formulário.
  lojas: string[];
  tetoLevantamento: string;
  tetoMensal: string;
  // Nomes de todos os campos recebidos, para recusar qualquer tentativa de mandar um endereço.
  camposRecebidos: string[];
};

export type CampoConfig = "fornecedor" | "modelo" | "chave" | "tetoLevantamento" | "tetoMensal";

export type ConfigNova = {
  ligada: boolean;
  fornecedor: string;
  modelo: string;
  // null = mantém a chave salva.
  chaveNova: string | null;
  tetoLevantamentoCentavos: number | null;
  tetoMensalCentavos: number | null;
  lojas: LojaHabilitada[];
};

export type Validacao =
  | { ok: true; nova: ConfigNova }
  | { ok: false; erros: Partial<Record<CampoConfig, string>>; geral?: "loja_recusada" | "endereco_livre" };

export const TETO_MAXIMO_CENTAVOS = 1_000_000; // US$ 10.000,00

// Aceita "1", "1,5", "1,50", "1.50", "US$ 1,00". Vazio = sem teto (null). Devolve "invalido" ou "negativo" para a tela.
export function lerDolares(texto: string): number | null | "invalido" | "negativo" {
  const t = texto.replace(/US\$/i, "").replace(/\s+/g, "").trim();
  if (t === "") return null;
  if (/^-/.test(t)) return "negativo";
  const m = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(t);
  if (!m) return "invalido";
  return Number(m[1]) * 100 + Number((m[2] ?? "0").padEnd(2, "0"));
}

export function formatarDolares(centavos: number | null): string {
  if (centavos === null) return "—";
  const inteiro = Math.floor(centavos / 100).toLocaleString("pt-BR");
  return `US$ ${inteiro},${String(centavos % 100).padStart(2, "0")}`;
}

// Só o número, para preencher o campo ("1,00").
export const dolaresParaCampo = (centavos: number | null): string =>
  centavos === null ? "" : `${Math.floor(centavos / 100)},${String(centavos % 100).padStart(2, "0")}`;

const CHAVE_PLAUSIVEL = /^[\x21-\x7e]{20,300}$/;
const CAMPO_DE_ENDERECO = /url|uri|endere|endpoint|host|base/i;

// lojasModelo: tenantIds das lojas de clientes marcados como modelo (as únicas habilitáveis no piloto).
export function validarConfig(atual: ConfigAtual, e: EntradaConfig, lojasModelo: ReadonlySet<string>, agora: Date = new Date()): Validacao {
  if (e.camposRecebidos.some((c) => CAMPO_DE_ENDERECO.test(c))) return { ok: false, erros: {}, geral: "endereco_livre" };
  if (e.lojas.some((id) => !lojasModelo.has(id))) return { ok: false, erros: {}, geral: "loja_recusada" };

  const erros: Partial<Record<CampoConfig, string>> = {};
  const fornecedor = fornecedorPorId(e.fornecedor);
  if (!fornecedor) erros.fornecedor = "Escolha um fornecedor da lista.";
  if (fornecedor && !combinacaoValida(fornecedor.id, e.modelo)) erros.modelo = "Escolha um modelo da lista.";

  const chave = e.chave.trim();
  const trocouFornecedor = !!atual.fornecedor && !!fornecedor && atual.fornecedor !== fornecedor.id;
  if (chave && !CHAVE_PLAUSIVEL.test(chave)) erros.chave = "A chave parece incompleta. Cole a chave inteira, sem espaços.";
  else if (!chave && trocouFornecedor) erros.chave = "Ao trocar de fornecedor, cole a chave nova.";
  else if (!chave && !atual.temChave && e.ligada) erros.chave = "Cole a chave da API para ligar a inteligência artificial.";

  const tetos: Record<"tetoLevantamento" | "tetoMensal", number | null> = { tetoLevantamento: null, tetoMensal: null };
  for (const campo of ["tetoLevantamento", "tetoMensal"] as const) {
    const v = lerDolares(e[campo]);
    if (v === "negativo") erros[campo] = "Use um valor igual ou maior que zero.";
    else if (v === "invalido") erros[campo] = "Use um valor em dólares, como 1,00.";
    else if (v !== null && v > TETO_MAXIMO_CENTAVOS) erros[campo] = "Use um valor de até US$ 10.000,00.";
    else tetos[campo] = v;
  }

  if (Object.keys(erros).length > 0) return { ok: false, erros };

  const desdeDe = new Map(atual.lojas.map((l) => [l.tenantId, l.desde]));
  const lojas = [...new Set(e.lojas)].sort().map((tenantId) => ({ tenantId, desde: desdeDe.get(tenantId) ?? agora.toISOString() }));
  return {
    ok: true,
    nova: {
      ligada: e.ligada,
      fornecedor: fornecedor!.id,
      modelo: e.modelo,
      chaveNova: chave || null,
      tetoLevantamentoCentavos: tetos.tetoLevantamento,
      tetoMensalCentavos: tetos.tetoMensal,
      lojas,
    },
  };
}

// Histórico. A chave nunca entra: a troca aparece como CAMPO_CHAVE sem antes nem depois, e a tela mostra o selo
// "Chave substituída".
export const CAMPO_CHAVE = "Chave da API";
export type Mudanca = { campo: string; antes: string | null; depois: string | null };

const nomeFornecedor = (id: string | null) => (id ? (fornecedorPorId(id)?.nome ?? id) : null);
const nomeModelo = (f: string | null, m: string | null) => (m ? (modeloDe(f, m)?.nome ?? m) : null);
const simNao = (b: boolean) => (b ? "Ligada" : "Desligada");

export function mudancasDaConfig(atual: ConfigAtual, nova: ConfigNova, nomeDaLoja: (tenantId: string) => string): Mudanca[] {
  const m: Mudanca[] = [];
  if (atual.ligada !== nova.ligada) m.push({ campo: "Inteligência artificial", antes: simNao(atual.ligada), depois: simNao(nova.ligada) });
  if (atual.fornecedor !== nova.fornecedor) m.push({ campo: "Fornecedor", antes: nomeFornecedor(atual.fornecedor), depois: nomeFornecedor(nova.fornecedor) });
  if (atual.modelo !== nova.modelo || atual.fornecedor !== nova.fornecedor) {
    const antes = nomeModelo(atual.fornecedor, atual.modelo);
    const depois = nomeModelo(nova.fornecedor, nova.modelo);
    if (antes !== depois) m.push({ campo: "Modelo", antes, depois });
  }
  if (nova.chaveNova) m.push({ campo: CAMPO_CHAVE, antes: null, depois: null });
  if (atual.tetoLevantamentoCentavos !== nova.tetoLevantamentoCentavos) {
    m.push({ campo: "Teto por levantamento", antes: formatarDolares(atual.tetoLevantamentoCentavos), depois: formatarDolares(nova.tetoLevantamentoCentavos) });
  }
  if (atual.tetoMensalCentavos !== nova.tetoMensalCentavos) {
    m.push({ campo: "Teto geral do mês", antes: formatarDolares(atual.tetoMensalCentavos), depois: formatarDolares(nova.tetoMensalCentavos) });
  }
  const antes = new Set(atual.lojas.map((l) => l.tenantId));
  const depois = new Set(nova.lojas.map((l) => l.tenantId));
  for (const id of [...new Set([...antes, ...depois])].sort()) {
    if (antes.has(id) !== depois.has(id)) {
      m.push({ campo: nomeDaLoja(id), antes: antes.has(id) ? "Habilitada" : "Não habilitada", depois: depois.has(id) ? "Habilitada" : "Não habilitada" });
    }
  }
  return m;
}
