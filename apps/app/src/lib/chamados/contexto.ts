// Quem está pedindo ajuda e de qual loja, sempre derivado de sessão + vínculo ativo (nunca do navegador).
// Funciona também com a loja em preparação ou pausada: é justamente quando a pessoa mais precisa falar com a gente.
import { prisma } from "@/lib/db";
import { lerResolucao } from "@/lib/loja";
import { ROTULO_PAPEL } from "@/lib/permissoes";
import type { Autor } from "./servico";

export async function autorDoSuporte(): Promise<Autor | null> {
  const r = await lerResolucao();
  if (!r) return null;
  const { sessao, resolucao } = r;
  const base = { identityId: sessao.identityId, nome: sessao.nome, email: sessao.email };
  if (resolucao.tipo === "ok") return { ...base, tenantId: resolucao.ctx.tenantId, nomeLoja: resolucao.ctx.nomeLoja, papel: resolucao.ctx.papel };
  if (resolucao.tipo === "suspensa") return { ...base, tenantId: resolucao.tenantId, nomeLoja: resolucao.nomeLoja, papel: resolucao.papel };
  if (resolucao.tipo === "preparando") {
    const v = await prisma.tenantMembership.findUnique({ where: { tenantId_identityId: { tenantId: resolucao.tenantId, identityId: sessao.identityId } }, select: { papel: true, estado: true } });
    if (!v || v.estado !== "ATIVO") return null;
    return { ...base, tenantId: resolucao.tenantId, nomeLoja: resolucao.nomeLoja, papel: v.papel };
  }
  return null;
}

export const rotuloDoPapel = (a: Pick<Autor, "papel">) => ROTULO_PAPEL[a.papel];
