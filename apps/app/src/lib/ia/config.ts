// Configuração de IA no servidor do app (onboarding-ia, ADR 0001). SÓ SERVIDOR: nenhum componente de cliente importa
// nada de src/lib/ia (um teste confere). A chave aberta existe só no retorno desta função, na hora da chamada: não vai
// para log, resposta, cache, nem variável NEXT_PUBLIC_*.
//
// Fonte, nesta ordem:
//   1. a cópia do Center feita pelo worker (IaConfigProjecao), com a chave ainda cifrada;
//   2. só se o Center não tiver configuração nenhuma: a reserva por variável de ambiente (IA_RESERVA_*).
// Sem configuração válida, com a chave que não abre ou com a IA desligada, a resposta é "indisponível", sem erro bruto.
import { prisma } from "@/lib/db";
import { combinacaoValida, type FornecedorId } from "./catalogo";
import { abrirChaveIa, cifraIaDisponivel } from "./cripto";

export type MotivoIndisponivel = "sem_config" | "desligada" | "incompleta" | "chave_ilegivel" | "loja_nao_habilitada";

export type ConfigIa =
  | {
      disponivel: true;
      origem: "center" | "reserva";
      fornecedor: FornecedorId;
      modelo: string;
      chave: string;
      tetoLevantamentoCentavos: number | null;
      tetoMensalCentavos: number | null;
    }
  | { disponivel: false; motivo: MotivoIndisponivel };

export type LinhaProjecao = {
  ligada: boolean;
  fornecedor: string | null;
  modelo: string | null;
  chaveCifrada: string | null;
  tetoLevantamentoCentavos: number | null;
  tetoMensalCentavos: number | null;
};

// Só as variáveis que a reserva lê; process.env serve, e os testes passam um objeto simples.
export type Ambiente = Record<string, string | undefined>;

const inteiro = (v: string | undefined): number | null => (v && /^\d{1,9}$/.test(v.trim()) ? Number(v.trim()) : null);

// Reserva do ADR: vale só quando o Center não tem configuração. A chave da reserva vem em claro do app.env (como os
// STRIPE_* do Center), por isso o Center continua sendo o caminho normal.
export function reservaDoAmbiente(env: Ambiente = process.env): ConfigIa | null {
  const fornecedor = env.IA_RESERVA_FORNECEDOR?.trim();
  const modelo = env.IA_RESERVA_MODELO?.trim();
  const chave = env.IA_RESERVA_CHAVE?.trim();
  if (!fornecedor && !modelo && !chave) return null;
  if (!fornecedor || !modelo || !chave || !combinacaoValida(fornecedor, modelo)) return { disponivel: false, motivo: "incompleta" };
  return {
    disponivel: true,
    origem: "reserva",
    fornecedor: fornecedor as FornecedorId,
    modelo,
    chave,
    tetoLevantamentoCentavos: inteiro(env.IA_RESERVA_TETO_LEVANTAMENTO_CENTAVOS),
    tetoMensalCentavos: inteiro(env.IA_RESERVA_TETO_MENSAL_CENTAVOS),
  };
}

// Decide a configuração a partir da linha copiada (ou da falta dela). Pura: os testes chamam direto.
export function resolverConfigIa(linha: LinhaProjecao | null, env: Ambiente = process.env): ConfigIa {
  if (!linha) return reservaDoAmbiente(env) ?? { disponivel: false, motivo: "sem_config" };
  if (!linha.ligada) return { disponivel: false, motivo: "desligada" };
  if (!linha.fornecedor || !linha.modelo || !linha.chaveCifrada || !combinacaoValida(linha.fornecedor, linha.modelo)) {
    return { disponivel: false, motivo: "incompleta" };
  }
  if (!cifraIaDisponivel()) return { disponivel: false, motivo: "chave_ilegivel" };
  // Abre com o fornecedor da própria linha: par trocado não abre.
  const chave = abrirChaveIa(linha.chaveCifrada, linha.fornecedor);
  if (!chave) return { disponivel: false, motivo: "chave_ilegivel" };
  return {
    disponivel: true,
    origem: "center",
    fornecedor: linha.fornecedor as FornecedorId,
    modelo: linha.modelo,
    chave,
    tetoLevantamentoCentavos: linha.tetoLevantamentoCentavos,
    tetoMensalCentavos: linha.tetoMensalCentavos,
  };
}

// Para uma loja: além da configuração, a loja precisa estar habilitada no Center (projeção da loja).
// Com a reserva, vale a lista IA_RESERVA_LOJAS (tenantIds separados por vírgula).
export async function configuracaoIaDaLoja(tenantId: string): Promise<ConfigIa> {
  try {
    const linha = await prisma.iaConfigProjecao.findUnique({ where: { id: "principal" } });
    const cfg = resolverConfigIa(linha);
    if (!cfg.disponivel) return cfg;
    const habilitada =
      cfg.origem === "center"
        ? !!(await prisma.tenantProjection.findUnique({ where: { tenantId }, select: { iaHabilitada: true } }))?.iaHabilitada
        : (process.env.IA_RESERVA_LOJAS ?? "").split(",").map((s) => s.trim()).includes(tenantId);
    return habilitada ? cfg : { disponivel: false, motivo: "loja_nao_habilitada" };
  } catch {
    // Banco fora do ar ou qualquer surpresa: a IA fica indisponível e os módulos seguem funcionando.
    return { disponivel: false, motivo: "sem_config" };
  }
}
