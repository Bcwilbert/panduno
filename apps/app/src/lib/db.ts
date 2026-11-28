import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/identity/client";

// Banco de identidade do produto. É a única conexão fixa do app: os bancos das lojas vêm do pool por loja.
const globalForPrisma = globalThis as unknown as { identidade?: PrismaClient };

export const prisma =
  globalForPrisma.identidade ??
  new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.IDENTITY_DATABASE_URL, max: 8 }) });

if (process.env.NODE_ENV !== "production") globalForPrisma.identidade = prisma;
