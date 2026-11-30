-- CreateTable
CREATE TABLE "IaUso" (
    "id" TEXT NOT NULL,
    "chaveIdempotencia" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "identityId" TEXT NOT NULL,
    "funcao" TEXT NOT NULL,
    "fornecedor" TEXT NOT NULL,
    "modelo" TEXT NOT NULL,
    "versaoRoteiro" TEXT NOT NULL,
    "mes" TEXT NOT NULL,
    "dia" TEXT NOT NULL,
    "estado" TEXT NOT NULL,
    "custoReservadoMicro" BIGINT NOT NULL,
    "custoMicro" BIGINT NOT NULL DEFAULT 0,
    "tokensEntrada" INTEGER NOT NULL DEFAULT 0,
    "tokensSaida" INTEGER NOT NULL DEFAULT 0,
    "pendenteParaCentro" BOOLEAN NOT NULL DEFAULT false,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IaUso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IaSaldoLoja" (
    "tenantId" TEXT NOT NULL,
    "consumidoMicro" BIGINT NOT NULL DEFAULT 0,
    "reservadoMicro" BIGINT NOT NULL DEFAULT 0,
    "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IaSaldoLoja_pkey" PRIMARY KEY ("tenantId")
);

-- CreateTable
CREATE TABLE "IaSaldoMes" (
    "mes" TEXT NOT NULL,
    "consumidoMicro" BIGINT NOT NULL DEFAULT 0,
    "reservadoMicro" BIGINT NOT NULL DEFAULT 0,
    "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IaSaldoMes_pkey" PRIMARY KEY ("mes")
);

-- CreateIndex
CREATE UNIQUE INDEX "IaUso_chaveIdempotencia_key" ON "IaUso"("chaveIdempotencia");

-- CreateIndex
CREATE INDEX "IaUso_tenantId_dia_idx" ON "IaUso"("tenantId", "dia");

-- CreateIndex
CREATE INDEX "IaUso_pendenteParaCentro_idx" ON "IaUso"("pendenteParaCentro");

-- CreateIndex
CREATE INDEX "IaUso_estado_criadoEm_idx" ON "IaUso"("estado", "criadoEm");
