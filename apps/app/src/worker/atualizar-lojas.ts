import { prisma } from "@/lib/db";
import { listarMigracoes, migrarBanco, versaoAtual } from "@/lib/tenant/migrar";
import { comProvisionador } from "./admin-pg";
import * as C from "./centro";
import { aplicarPrivilegios } from "./passos";
import { descreverErro } from "@/lib/log";

// Lojas abertas antes de uma migração nova não passam de novo pelo provisionamento. Este passo, a cada ciclo do worker,
// leva TODA loja registrada até a versão atual do schema: migra sob o lock do banco da loja e reaplica os privilégios
// da role de execução (as tabelas novas nascem sem permissão). Uma loja que falha não segura as outras.
export type ResultadoAtualizacao = { tenantId: string; de: string | null; para: string; ok: boolean; erro?: string };

export async function atualizarLojasDefasadas(opcoes: { apenasLoja?: string; temCentro?: boolean } = {}): Promise<ResultadoAtualizacao[]> {
  const migracoes = listarMigracoes();
  const alvo = versaoAtual(migracoes);
  const pendentes = await prisma.tenantConnection.findMany({
    where: { ...(opcoes.apenasLoja ? { tenantId: opcoes.apenasLoja } : {}), OR: [{ schemaVersion: null }, { schemaVersion: { not: alvo } }] },
    select: { tenantId: true, dbName: true, roleName: true, schemaVersion: true },
  });
  const saida: ResultadoAtualizacao[] = [];
  for (const l of pendentes) {
    try {
      await comProvisionador(l.dbName, async (c) => {
        await migrarBanco(c, migracoes);
        await aplicarPrivilegios(c, l.roleName);
      });
      await prisma.tenantConnection.update({ where: { tenantId: l.tenantId }, data: { schemaVersion: alvo } });
      if (opcoes.temCentro !== false) await C.gravarVersaoSchema(l.tenantId, alvo);
      saida.push({ tenantId: l.tenantId, de: l.schemaVersion, para: alvo, ok: true });
    } catch (e) {
      saida.push({ tenantId: l.tenantId, de: l.schemaVersion, para: alvo, ok: false, erro: descreverErro(e) });
    }
  }
  return saida;
}
