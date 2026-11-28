// Catálogo de módulos do Panduno: fonte única de "o que existe" (a tela inicial, o seletor e o menu leem daqui).
// Módulo novo = uma entrada nova aqui. Quem pode usar cada um sai de permissoes.ts; o que a loja contratou, da projeção
// (TenantProjection.modulos, mesma chave). WHATSAPP é recurso de avisos, não tem tela: de propósito, não está aqui.
import type { ItemMenu } from "@/lib/permissoes";

export type ModuloChave = "CHECKLISTS" | "ESTOQUE" | "PRODUCAO" | "PRECIFICACAO";

export type Modulo = {
  chave: ModuloChave;
  nome: string;
  descricao: string;
  // Já construído (tem tela) ou ainda "em breve" (só vitrine).
  disponivel: boolean;
  // Para onde o cartão leva e para onde o colaborador com um módulo só entra direto.
  inicio: string;
  // Páginas do módulo no menu (a permissão de cada uma continua em permissoes.ts).
  menu: ItemMenu[];
  // Prefixos de rota que pertencem ao módulo: dizem em qual módulo a pessoa está e o que exige contratação.
  rotas: string[];
};

export const CATALOGO: readonly Modulo[] = [
  {
    chave: "CHECKLISTS",
    nome: "Checklists",
    descricao: "As rotinas do turno de cada setor, com revisão e plano de ação.",
    disponivel: true,
    inicio: "/checklists",
    menu: ["hoje", "revisao", "planos", "modelos", "agenda"],
    rotas: ["/checklists", "/revisao", "/planos", "/modelos", "/agenda", "/executar"],
  },
  { chave: "ESTOQUE", nome: "Estoque", descricao: "Entradas, saídas e contagem do que tem na loja.", disponivel: false, inicio: "/estoque", menu: [], rotas: ["/estoque"] },
  { chave: "PRODUCAO", nome: "Produção", descricao: "Fichas e ordens de produção da cozinha.", disponivel: false, inicio: "/producao", menu: [], rotas: ["/producao"] },
  { chave: "PRECIFICACAO", nome: "Precificação", descricao: "Custo dos pratos e preço de venda com margem.", disponivel: false, inicio: "/precificacao", menu: [], rotas: ["/precificacao"] },
];

export const moduloPorChave = (chave: string): Modulo | undefined => CATALOGO.find((m) => m.chave === chave);

const dentro = (path: string, prefixo: string) => path === prefixo || path.startsWith(`${prefixo}/`);

// Módulo dono de uma rota, ou null para o nível da loja (início, setores, pessoas, assinatura, chamados...).
export function moduloDaRota(path: string): Modulo | null {
  return CATALOGO.find((m) => m.rotas.some((r) => dentro(path, r))) ?? null;
}
