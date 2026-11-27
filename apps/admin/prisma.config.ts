import type { PrismaConfig } from "prisma";

// Só import de tipo: assim o arquivo funciona também na imagem de produção.
// Sem DATABASE_URL o `prisma generate` ainda roda (build); o migrate exige a variável.
const config: PrismaConfig = {
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DATABASE_URL ?? "" },
};

export default config;
