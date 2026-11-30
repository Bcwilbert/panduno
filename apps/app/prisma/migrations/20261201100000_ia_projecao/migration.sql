-- AlterTable
ALTER TABLE "TenantProjection" ADD COLUMN     "iaHabilitada" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "iaHabilitadaDesde" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "IaConfigProjecao" (
    "id" TEXT NOT NULL DEFAULT 'principal',
    "ligada" BOOLEAN NOT NULL DEFAULT false,
    "fornecedor" TEXT,
    "modelo" TEXT,
    "chaveCifrada" TEXT,
    "tetoLevantamentoCentavos" INTEGER,
    "tetoMensalCentavos" INTEGER,
    "versaoCenter" TIMESTAMP(3) NOT NULL,
    "copiadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IaConfigProjecao_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "IaConfigProjecao_linha_unica" CHECK ("id" = 'principal')
);
