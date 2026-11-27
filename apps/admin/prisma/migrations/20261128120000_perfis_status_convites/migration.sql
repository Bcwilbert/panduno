-- Perfis: SUPPORT vira COMERCIAL e entra FINANCEIRO. Enum do Postgres não perde valor,
-- então criamos o tipo novo, convertemos a coluna com um CASE e descartamos o antigo.
CREATE TYPE "Role_new" AS ENUM ('OWNER', 'ADMIN', 'FINANCEIRO', 'COMERCIAL');
ALTER TABLE "user" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "user" ALTER COLUMN "role" TYPE "Role_new" USING (
  CASE "role"::text WHEN 'SUPPORT' THEN 'COMERCIAL' ELSE "role"::text END
)::"Role_new";
ALTER TABLE "user" ALTER COLUMN "role" SET DEFAULT 'COMERCIAL';
DROP TYPE "Role";
ALTER TYPE "Role_new" RENAME TO "Role";

-- Status de lead: CONTATADO e QUALIFICADO viram EM_CONTATO; DESCARTADO vira PERDIDO.
CREATE TYPE "LeadStatus_new" AS ENUM ('NOVO', 'EM_CONTATO', 'DEMO_MARCADA', 'DEMO_FEITA', 'CONVERTIDO', 'PERDIDO');
DROP INDEX "Lead_status_idx";
ALTER TABLE "Lead" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Lead" ALTER COLUMN "status" TYPE "LeadStatus_new" USING (
  CASE "status"::text
    WHEN 'CONTATADO' THEN 'EM_CONTATO'
    WHEN 'QUALIFICADO' THEN 'EM_CONTATO'
    WHEN 'DESCARTADO' THEN 'PERDIDO'
    ELSE "status"::text
  END
)::"LeadStatus_new";
ALTER TABLE "Lead" ALTER COLUMN "status" SET DEFAULT 'NOVO';
DROP TYPE "LeadStatus";
ALTER TYPE "LeadStatus_new" RENAME TO "LeadStatus";
CREATE INDEX "Lead_status_idx" ON "Lead"("status");

-- Lead: data da demonstração e momento da última troca de status.
ALTER TABLE "Lead" ADD COLUMN "demoEm" TIMESTAMP(3),
ADD COLUMN "statusAtualizadoEm" TIMESTAMP(3);

-- Convites de usuário (guardamos só o hash do token).
CREATE TABLE "Convite" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "usadoEm" TIMESTAMP(3),
    "criadoPor" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Convite_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Convite_tokenHash_key" ON "Convite"("tokenHash");
CREATE INDEX "Convite_email_idx" ON "Convite"("email");
