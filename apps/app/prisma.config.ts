import type { PrismaConfig } from "prisma";

// Identidade do produto. Sem IDENTITY_DATABASE_URL o `prisma generate` ainda roda (build);
// o migrate exige a variável.
const config: PrismaConfig = {
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.IDENTITY_DATABASE_URL ?? "" },
};

export default config;
