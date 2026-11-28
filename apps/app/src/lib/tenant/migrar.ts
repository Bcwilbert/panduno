import { createHash } from "node:crypto";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import type { Client } from "pg";

// Migrador do banco de loja. Aplica prisma-tenant/migrations/*/migration.sql em ordem de nome, uma
// transação por migração, e registra cada uma em _panduno_migracoes (nome + checksum).
// Fica sob um lock consultivo: dois workers migrando a mesma loja se serializam.
// Não usa o `prisma migrate` porque ele precisa de um processo por banco e de shadow database.

export type Migracao = { nome: string; sql: string; checksum: string };

export function dirMigracoes() {
  return process.env.TENANT_MIGRATIONS_DIR ?? path.join(process.cwd(), "prisma-tenant", "migrations");
}

export function listarMigracoes(dir = dirMigracoes()): Migracao[] {
  if (!existsSync(dir)) throw new Error(`Pasta de migrações da loja não encontrada: ${dir}`);
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
    .map((nome) => {
      const sql = readFileSync(path.join(dir, nome, "migration.sql"), "utf8");
      return { nome, sql, checksum: createHash("sha256").update(sql).digest("hex") };
    });
}

export const versaoAtual = (migracoes = listarMigracoes()) => migracoes.at(-1)?.nome ?? "vazia";

// `cliente` é uma conexão (pg.Client) já aberta, com a identidade de migração, NO banco da loja.
export async function migrarBanco(cliente: Client, migracoes = listarMigracoes()) {
  await cliente.query("SELECT pg_advisory_lock(hashtext('panduno_migrar_loja'))");
  try {
    await cliente.query(`CREATE TABLE IF NOT EXISTS _panduno_migracoes (
      nome text PRIMARY KEY, checksum text NOT NULL, aplicada_em timestamptz NOT NULL DEFAULT now())`);
    const feitas = new Map(
      (await cliente.query<{ nome: string; checksum: string }>("SELECT nome, checksum FROM _panduno_migracoes")).rows.map((r) => [r.nome, r.checksum]),
    );
    const aplicadas: string[] = [];
    for (const m of migracoes) {
      const antes = feitas.get(m.nome);
      if (antes) {
        if (antes !== m.checksum) throw new Error(`A migração ${m.nome} foi alterada depois de aplicada.`);
        continue;
      }
      await cliente.query("BEGIN");
      try {
        await cliente.query(m.sql);
        await cliente.query("INSERT INTO _panduno_migracoes (nome, checksum) VALUES ($1, $2)", [m.nome, m.checksum]);
        await cliente.query("COMMIT");
      } catch (e) {
        await cliente.query("ROLLBACK");
        throw e;
      }
      aplicadas.push(m.nome);
    }
    return { aplicadas, versao: versaoAtual(migracoes) };
  } finally {
    await cliente.query("SELECT pg_advisory_unlock(hashtext('panduno_migrar_loja'))");
  }
}
