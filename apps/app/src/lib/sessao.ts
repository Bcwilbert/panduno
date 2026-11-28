import { headers } from "next/headers";
import { auth } from "@/lib/auth";

export type Sessao = { identityId: string; nome: string; email: string };

export async function getSessao(): Promise<Sessao | null> {
  const s = await auth.api.getSession({ headers: await headers() });
  return s ? { identityId: s.user.id, nome: s.user.name, email: s.user.email } : null;
}
