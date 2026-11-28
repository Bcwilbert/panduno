import { Client } from "pg";

// Conexão com a identidade de provisionamento/migração (ADMIN_DATABASE_URL), que cria bancos e roles de loja.
// É outra credencial, separada da role de execução que o app usa em cada loja.
export async function conectarComoProvisionador(banco?: string): Promise<Client> {
  const base = process.env.ADMIN_DATABASE_URL;
  if (!base) throw new Error("ADMIN_DATABASE_URL não está definida.");
  const u = new URL(base);
  if (banco) u.pathname = `/${banco}`;
  const c = new Client({ connectionString: u.toString() });
  await c.connect();
  return c;
}

export async function comProvisionador<T>(banco: string | undefined, fn: (c: Client) => Promise<T>): Promise<T> {
  const c = await conectarComoProvisionador(banco);
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}
