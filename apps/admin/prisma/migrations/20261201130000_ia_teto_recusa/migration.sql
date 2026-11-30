-- Recusa por teto trazida pelo worker (ajuste do QA no ticket 04). O worker grava com SELECT, INSERT e UPDATE só nesta
-- tabela (infra/kvm/init-producao.sql).
CREATE TABLE "AiTetoRecusa" (
    "escopo" TEXT NOT NULL,
    "tenantId" TEXT,
    "mes" TEXT,
    "necessarioMicro" BIGINT NOT NULL,
    "recusadoEm" TIMESTAMP(3) NOT NULL,
    "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiTetoRecusa_pkey" PRIMARY KEY ("escopo")
);

CREATE INDEX "AiTetoRecusa_tenantId_idx" ON "AiTetoRecusa"("tenantId");
