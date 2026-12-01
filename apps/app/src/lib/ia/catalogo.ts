// Lista fixa de fornecedores e modelos de IA (onboarding-ia, ADR 0001). Não existe campo de endereço na tela:
// o endereço de cada fornecedor vem daqui, o que fecha a porta para mandar a chave a um servidor qualquer.
// Fornecedor ou modelo novo = uma entrada nova aqui, com revisão no PR.
// O mesmo arquivo existe em apps/app/src/lib/ia/catalogo.ts e em apps/admin/src/lib/ia/catalogo.ts (um teste compara).
// Os nomes e ids dos modelos vêm da análise do CTO (tracker/onboarding-ia/analises/cto.md, lidos nas páginas oficiais
// em 2026-11-29). Confirme o id exato na documentação do fornecedor antes de incluir um modelo novo.

export type FornecedorId = "anthropic" | "openai";

// Preço em US$ por 1 milhão de tokens (entrada e saída). Usado só para ESTIMAR o custo antes da chamada; a conta final
// usa os tokens que o fornecedor informa. Fonte: páginas oficiais de preço, lidas em PRECOS_FONTE (análise do CTO).
export type Preco = { entrada: number; saida: number };
export const PRECOS_FONTE = "2026-11-29";

export type Modelo = { id: string; nome: string; preco: Preco };

export type Fornecedor = {
  id: FornecedorId;
  nome: string;
  // Origem fixa da API. Só https e só este host.
  api: string;
  modelos: readonly Modelo[];
};

export const FORNECEDORES: readonly Fornecedor[] = [
  {
    id: "anthropic",
    nome: "Anthropic",
    api: "https://api.anthropic.com",
    modelos: [
      { id: "claude-sonnet-5-5", nome: "Claude Sonnet 5.5", preco: { entrada: 2.0, saida: 10.0 } },
      { id: "claude-haiku-5-5", nome: "Claude Haiku 5.5", preco: { entrada: 0.1, saida: 0.5 } },
    ],
  },
  {
    id: "openai",
    nome: "OpenAI",
    api: "https://api.openai.com",
    modelos: [
      { id: "gpt-6.2-sol", nome: "GPT-6.2 Sol", preco: { entrada: 2.0, saida: 10.0 } },
      { id: "gpt-6-luna", nome: "GPT-6 Luna", preco: { entrada: 0.1, saida: 0.5 } },
    ],
  },
];

export const fornecedorPorId = (id: string | null | undefined): Fornecedor | undefined => FORNECEDORES.find((f) => f.id === id);

export function modeloDe(fornecedor: string | null | undefined, modelo: string | null | undefined): Modelo | undefined {
  return fornecedorPorId(fornecedor)?.modelos.find((m) => m.id === modelo);
}

export const combinacaoValida = (fornecedor: string, modelo: string): boolean => !!modeloDe(fornecedor, modelo);
