import type { Role } from "@/generated/prisma/enums";

export type Area = "leads" | "clientes" | "planos" | "assinaturas" | "chamados" | "usuarios" | "pagamentos";
export type Nivel = "tudo" | "ver" | "nenhum";

export const ROTULO_ROLE: Record<Role, string> = {
  OWNER: "Dono",
  ADMIN: "Administrador",
  FINANCEIRO: "Financeiro",
  COMERCIAL: "Comercial",
};

export const ROLES: Role[] = ["OWNER", "ADMIN", "FINANCEIRO", "COMERCIAL"];

export const ROTULO_AREA: Record<Area, string> = {
  leads: "Leads",
  clientes: "Clientes",
  planos: "Planos",
  assinaturas: "Assinaturas",
  chamados: "Chamados de suporte",
  usuarios: "Usuários do painel",
  pagamentos: "Pagamentos (Stripe)",
};

export const AREAS: Area[] = ["leads", "clientes", "planos", "assinaturas", "chamados", "usuarios", "pagamentos"];

// Fonte única da matriz de permissões. Páginas, server actions, menu e a tabela de Configurações leem daqui.
export const MATRIZ: Record<Role, Record<Area, Nivel>> = {
  OWNER: { leads: "tudo", clientes: "tudo", planos: "tudo", assinaturas: "tudo", chamados: "tudo", usuarios: "tudo", pagamentos: "tudo" },
  ADMIN: { leads: "tudo", clientes: "tudo", planos: "tudo", assinaturas: "tudo", chamados: "tudo", usuarios: "tudo", pagamentos: "ver" },
  FINANCEIRO: { leads: "nenhum", clientes: "ver", planos: "tudo", assinaturas: "tudo", chamados: "tudo", usuarios: "nenhum", pagamentos: "ver" },
  COMERCIAL: { leads: "tudo", clientes: "tudo", planos: "ver", assinaturas: "ver", chamados: "tudo", usuarios: "nenhum", pagamentos: "nenhum" },
};

export const nivelDe = (role: Role, area: Area): Nivel => MATRIZ[role][area];
export const podeVer = (role: Role, area: Area) => nivelDe(role, area) !== "nenhum";
export const podeEditar = (role: Role, area: Area) => nivelDe(role, area) === "tudo";

// Só o Dono mexe em outro Dono (criar, promover, editar, desativar).
export function podeGerirPerfil(eu: Role, alvo: Role) {
  return alvo !== "OWNER" || eu === "OWNER";
}
