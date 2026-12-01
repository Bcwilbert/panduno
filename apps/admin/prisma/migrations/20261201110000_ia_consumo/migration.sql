-- CreateTable
CREATE TABLE "AiConsumoDia" (
    "tenantId" TEXT NOT NULL,
    "dia" TEXT NOT NULL,
    "funcao" TEXT NOT NULL,
    "custoMicro" BIGINT NOT NULL DEFAULT 0,
    "chamadas" INTEGER NOT NULL DEFAULT 0,
    "tokensEntrada" BIGINT NOT NULL DEFAULT 0,
    "tokensSaida" BIGINT NOT NULL DEFAULT 0,
    "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiConsumoDia_pkey" PRIMARY KEY ("tenantId","dia","funcao")
);

-- CreateIndex
CREATE INDEX "AiConsumoDia_dia_idx" ON "AiConsumoDia"("dia");
