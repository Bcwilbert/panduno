import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/tenant/client";
import { prisma as identidade } from "@/lib/db";
import { decifrar } from "@/lib/cripto";

export type BancoLoja = PrismaClient;

type Entrada = { client: BancoLoja; chave: string; ultimoUso: number; resolvidoEm: number };

type Limites = {
  // Quantos bancos de loja podem ter pool aberto ao mesmo tempo nesta réplica.
  maxPools: number;
  // Conexões por pool.
  maxConexoes: number;
  // Pool sem uso por este tempo é encerrado.
  ociosoMs: number;
  // De quanto em quanto tempo o registro de conexões é consultado de novo (loja movida de cluster, senha trocada).
  revalidarMs: number;
};

const limites: Limites = {
  maxPools: Number(process.env.TENANT_MAX_POOLS ?? 20),
  maxConexoes: Number(process.env.TENANT_POOL_MAX ?? 3),
  ociosoMs: Number(process.env.TENANT_POOL_OCIOSO_MS ?? 60_000),
  revalidarMs: 30_000,
};

const globalPool = globalThis as unknown as { poolsLojas?: Map<string, Entrada>; varredor?: NodeJS.Timeout };
const pools = (globalPool.poolsLojas ??= new Map<string, Entrada>());

export function configurarPools(parcial: Partial<Limites>) {
  Object.assign(limites, parcial);
}

export type ConexaoLoja = { host: string; port: number; dbName: string; roleName: string; senha: string };

// Campos separados (e não uma URL): a senha não precisa de codificação e não aparece em nenhuma string de conexão.
export const configPg = (c: ConexaoLoja, max: number, ociosoMs: number) => ({
  host: c.host,
  port: c.port,
  database: c.dbName,
  user: c.roleName,
  password: c.senha,
  max,
  idleTimeoutMillis: ociosoMs,
});

async function fechar(id: string) {
  const e = pools.get(id);
  pools.delete(id);
  if (e) await e.client.$disconnect().catch(() => {});
}

export async function encerrarOciosos(agora = Date.now()) {
  for (const [id, e] of [...pools]) if (agora - e.ultimoUso >= limites.ociosoMs) await fechar(id);
}

export async function encerrarTodosOsPools() {
  for (const id of [...pools.keys()]) await fechar(id);
  if (globalPool.varredor) clearInterval(globalPool.varredor);
  globalPool.varredor = undefined;
}

export const estatisticasPools = () => ({ abertos: pools.size, lojas: [...pools.keys()], limites: { ...limites } });

function iniciarVarredor() {
  if (globalPool.varredor) return;
  globalPool.varredor = setInterval(() => void encerrarOciosos(), Math.max(1000, Math.min(limites.ociosoMs, 30_000)));
  globalPool.varredor.unref();
}

// Resolve o identificador interno da loja no registro privado de conexões e devolve o cliente do banco DAQUELA loja.
// Quem chama já validou sessão + vínculo: esta função nunca recebe nada que venha direto do navegador.
export async function bancoDaLoja(tenantId: string): Promise<BancoLoja> {
  const agora = Date.now();
  const existente = pools.get(tenantId);
  if (existente && agora - existente.resolvidoEm < limites.revalidarMs) {
    existente.ultimoUso = agora;
    return existente.client;
  }
  const c = await identidade.tenantConnection.findUnique({ where: { tenantId } });
  if (!c) throw new Error("Loja sem conexão registrada.");
  const chave = [c.host, c.port, c.dbName, c.roleName, c.passwordEnc].join("|");
  if (existente && existente.chave === chave) {
    existente.ultimoUso = agora;
    existente.resolvidoEm = agora;
    return existente.client;
  }
  if (existente) await fechar(tenantId);

  // Teto de pools: encerra o menos usado recentemente antes de abrir outro.
  while (pools.size >= limites.maxPools) {
    const maisAntigo = [...pools.entries()].sort((a, b) => a[1].ultimoUso - b[1].ultimoUso)[0];
    await fechar(maisAntigo[0]);
  }
  const conexao: ConexaoLoja = { host: c.host, port: c.port, dbName: c.dbName, roleName: c.roleName, senha: decifrar(c.passwordEnc) };
  const client = new PrismaClient({ adapter: new PrismaPg(configPg(conexao, limites.maxConexoes, limites.ociosoMs)) });
  pools.set(tenantId, { client, chave, ultimoUso: agora, resolvidoEm: agora });
  iniciarVarredor();
  return client;
}
