import type { PrismaConfig } from "prisma";

// Só gera o cliente do banco de loja. Quem aplica as migrações de loja é o worker, banco a banco.
const config: PrismaConfig = {
  schema: "prisma-tenant/schema.prisma",
  datasource: { url: process.env.TENANT_DATABASE_URL ?? "" },
};

export default config;
