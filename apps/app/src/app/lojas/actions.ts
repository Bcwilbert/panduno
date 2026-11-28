"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSessao } from "@/lib/sessao";
import { lojasDaPessoa } from "@/lib/contexto";
import { COOKIE_LOJA } from "@/lib/loja";

// O tenantId vem do navegador: só vale se a pessoa tem vínculo ativo com ele.
export async function escolherLoja(tenantId: string) {
  const sessao = await getSessao();
  if (!sessao) redirect("/login");
  const lojas = await lojasDaPessoa(sessao.identityId);
  if (!lojas.some((l) => l.tenantId === tenantId)) redirect("/lojas");
  (await cookies()).set(COOKIE_LOJA, tenantId, {
    httpOnly: true,
    sameSite: "lax",
    secure: (process.env.APP_URL ?? "").startsWith("https"),
    path: "/",
  });
  redirect("/");
}
