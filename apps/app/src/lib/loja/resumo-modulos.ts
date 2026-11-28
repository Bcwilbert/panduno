import type { ContextoLoja } from "@/lib/contexto";
import { pode } from "@/lib/permissoes";
import { contagensMenu, rotinasDeHoje } from "./hoje";

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// Resumo vivo do cartão de Checklists na tela inicial. Reaproveita as consultas do Hoje e do menu: nada novo no banco.
export async function resumoChecklists(ctx: ContextoLoja): Promise<string> {
  const gestor = pode(ctx.ator, "pessoas.ver");
  const [hoje, c] = await Promise.all([rotinasDeHoje(ctx, { soMinhas: !gestor }), contagensMenu(ctx)]);
  const atrasadas = hoje.rotinas.filter((r) => r.situacao === "ATRASADA").length;
  const partes = [
    atrasadas > 0 ? plural(atrasadas, "rotina atrasada", "rotinas atrasadas") : null,
    c.revisao > 0 ? `${c.revisao} para revisar` : null,
    c.planos > 0 ? plural(c.planos, "plano de ação aberto", "planos de ação abertos") : null,
  ].filter((p): p is string => p !== null);
  return partes.length > 0 ? partes.join(" · ") : "Tudo em dia por aqui";
}
