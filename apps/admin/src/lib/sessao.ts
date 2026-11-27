import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { podeEditar, podeVer, type Area } from "@/lib/permissoes";
import type { Role } from "@/generated/prisma/enums";

export type Sessao = { id: string; name: string; email: string; role: Role };

export async function getSessao(): Promise<Sessao | null> {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return null;
  const u = s.user as typeof s.user & { role?: Role; ativo?: boolean };
  if (u.ativo === false) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role ?? "COMERCIAL" };
}

export async function exigirSessao(): Promise<Sessao> {
  const s = await getSessao();
  if (!s) redirect("/login");
  return s;
}

// Para páginas: sem permissão, volta para o Painel.
export async function exigirAcesso(area: Area, nivel: "ver" | "tudo" = "ver"): Promise<Sessao> {
  const s = await exigirSessao();
  if (!(nivel === "tudo" ? podeEditar(s.role, area) : podeVer(s.role, area))) redirect("/");
  return s;
}

// Para server actions e rotas: sem permissão, lança erro (a barreira de verdade fica aqui, não no menu).
export async function exigirPermissao(area: Area, nivel: "ver" | "tudo" = "tudo"): Promise<Sessao> {
  const s = await getSessao();
  if (!s) throw new Error("Sessão expirada. Entre de novo.");
  if (!(nivel === "tudo" ? podeEditar(s.role, area) : podeVer(s.role, area))) throw new Error("Seu perfil não tem permissão para isto.");
  return s;
}
