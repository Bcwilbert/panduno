import { prisma } from "@/lib/db";
import { materializarLoja, type ResultadoMaterializacao } from "@/lib/loja/materializar";
import { bancoDaLoja } from "@/lib/tenant/pool";
import { registrarErro } from "@/lib/log";

// Percorre as lojas prontas e materializa o turno de cada uma. Não precisa do Center: lê o registro de lojas do produto.
// Uma loja com problema não impede as outras (e o erro vai para o log do worker).
let ultimaRodada = 0;
const INTERVALO_MS = Number(process.env.TURNOS_INTERVALO_MS ?? 30_000);

export async function materializarTodasAsLojas(opcoes: { forcar?: boolean; agora?: Date } = {}): Promise<(ResultadoMaterializacao & { tenantId: string })[]> {
  const t = Date.now();
  if (!opcoes.forcar && t - ultimaRodada < INTERVALO_MS) return [];
  ultimaRodada = t;
  const lojas = await prisma.tenantProjection.findMany({ where: { statusLoja: "READY" }, select: { tenantId: true } });
  const saida: (ResultadoMaterializacao & { tenantId: string })[] = [];
  for (const { tenantId } of lojas) {
    try {
      saida.push({ tenantId, ...(await materializarLoja(await bancoDaLoja(tenantId), opcoes.agora)) });
    } catch (e) {
      registrarErro(`[worker] turno da loja ${tenantId} não materializou:`, e);
    }
  }
  return saida;
}
