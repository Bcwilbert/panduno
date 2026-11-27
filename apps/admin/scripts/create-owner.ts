// Uso: CREATE_OWNER_PASSWORD='...' npm run create-owner -- --email X --name Y
// Sem a variável, a senha é pedida no terminal (sem eco).
import "dotenv/config";
import { createInterface } from "node:readline";
import { criarUsuario } from "../src/lib/usuarios";
import { prisma } from "../src/lib/db";

function arg(nome: string) {
  const i = process.argv.indexOf(`--${nome}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function perguntarSenha(): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const out = rl as unknown as { _writeToOutput: (s: string) => void };
    process.stdout.write("Senha (mín. 10 caracteres): ");
    out._writeToOutput = () => {};
    rl.question("", (r) => {
      rl.close();
      process.stdout.write("\n");
      resolve(r);
    });
  });
}

async function main() {
  const email = arg("email");
  const name = arg("name");
  if (!email || !name) {
    console.error("Uso: npm run create-owner -- --email X --name Y  (senha em CREATE_OWNER_PASSWORD)");
    process.exit(1);
  }
  const password = process.env.CREATE_OWNER_PASSWORD || (await perguntarSenha());
  if (password.length < 10) {
    console.error("A senha precisa ter pelo menos 10 caracteres.");
    process.exit(1);
  }
  const u = await criarUsuario({ email, name, password, role: "OWNER" });
  console.log(`Proprietário criado: ${u.email}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
