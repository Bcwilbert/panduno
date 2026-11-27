import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import type { Role } from "@/generated/prisma/enums";

export type Sessao = { id: string; name: string; email: string; role: Role };

export async function getSessao(): Promise<Sessao | null> {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return null;
  const u = s.user as typeof s.user & { role?: Role; ativo?: boolean };
  if (u.ativo === false) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role ?? "SUPPORT" };
}

export async function exigirSessao(): Promise<Sessao> {
  const s = await getSessao();
  if (!s) redirect("/login");
  return s;
}

export async function exigirGestor(): Promise<Sessao> {
  const s = await exigirSessao();
  if (s.role === "SUPPORT") redirect("/");
  return s;
}

export async function exigirDono(): Promise<Sessao> {
  const s = await exigirSessao();
  if (s.role !== "OWNER") redirect("/");
  return s;
}
