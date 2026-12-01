// Regras puras do onboarding com o Panduno (onboarding-ia, ticket 05): quem pode conversar, qual é o estado efetivo
// da loja, quando o Início desvia para a apresentação e quando a ciência do aviso vale. Nada aqui toca banco.
import { fornecedorPorId } from "@/lib/ia/catalogo";

// Versão do aviso mostrado antes da conversa (texto da fatia A, confirmado pelo CMO em 2026-11-30).
// Mudou o texto = nova versão = o titular lê de novo antes do próximo envio.
// "-d3": item 3 novo e item "Corrigir" (critério D3 do ticket 09). Quem deu ciência na versão anterior lê de novo.
export const VERSAO_AVISO = "fatia-a-2026-11-30-d3";
// Versão do roteiro que vai junto de cada chamada (fica no uso, para o QA reproduzir).
// 09: o valor do fato pede as palavras do próprio titular.
export const VERSAO_ROTEIRO = "onboarding-09-v1";

export type EstadoOnboarding = "PENDENTE" | "EM_ANDAMENTO" | "CONCLUIDO" | "DISPENSADO";

export type DadosLoja = {
  papel: "TITULAR" | "GERENTE" | "COLABORADOR";
  statusLoja: string;
  iaHabilitada: boolean;
  // Direitos da projeção da loja (o Center decide; o worker copia).
  modulos: { chave: string; origem: string; estado: string }[];
};

// Loja Modelo, conferida pelo próprio app: tem direito de origem MODELO (cortesia da loja modelo, dada pelo Center).
export const ehLojaModelo = (d: Pick<DadosLoja, "modulos">) => d.modulos.some((m) => m.origem === "MODELO" && m.estado === "ATIVO");

// Só o titular, numa loja pronta, habilitada no Center E marcada como modelo, com direito vigente. Fora do piloto: todo
// o resto (gerente, colaborador, loja de cliente em teste, ativa ou em retentativa, loja suspensa ou cancelada).
export function elegivel(d: DadosLoja): boolean {
  return d.papel === "TITULAR" && d.statusLoja === "READY" && d.iaHabilitada && ehLojaModelo(d) && d.modulos.some((m) => m.estado === "ATIVO");
}

// Sem linha de estado: dispensada, salvo se a loja for elegível (habilitação explícita no Center), quando conta como pendente.
export function estadoEfetivo(registro: EstadoOnboarding | null, eleg: boolean): EstadoOnboarding {
  if (registro) return registro;
  return eleg ? "PENDENTE" : "DISPENSADO";
}

// O Início desvia para a apresentação uma vez só: pendente e ainda não apresentada.
export function desviarNoInicio(eleg: boolean, estado: EstadoOnboarding, apresentadaEm: Date | null): boolean {
  return eleg && estado === "PENDENTE" && !apresentadaEm;
}

// O Início mostra o cartão "Continuar conversa" quando há conversa por fazer e o desvio já aconteceu (ou já começou).
export function mostrarCartaoNoInicio(eleg: boolean, estado: EstadoOnboarding, apresentadaEm: Date | null): boolean {
  return eleg && (estado === "EM_ANDAMENTO" || (estado === "PENDENTE" && !!apresentadaEm));
}

export type Ciencia = { versaoAviso: string | null; cienciaFornecedor: string | null };

// A ciência vale para a versão atual do aviso E para o fornecedor que está configurado agora.
export const cienciaValida = (c: Ciencia, fornecedorAtual: string | null) => !!fornecedorAtual && c.versaoAviso === VERSAO_AVISO && c.cienciaFornecedor === fornecedorAtual;

// Por que o aviso aparece de novo para quem já tinha dado ciência.
export function mudancaDoAviso(c: Ciencia, fornecedorAtual: string | null): "fornecedor" | "texto" | null {
  if (!c.versaoAviso) return null;
  if (fornecedorAtual && c.cienciaFornecedor !== fornecedorAtual) return "fornecedor";
  if (c.versaoAviso !== VERSAO_AVISO) return "texto";
  return null;
}

export const nomeDoFornecedor = (id: string | null) => (id ? (fornecedorPorId(id)?.nome ?? id) : "um fornecedor de inteligência artificial");
