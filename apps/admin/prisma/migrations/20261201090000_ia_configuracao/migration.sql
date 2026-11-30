-- CreateTable
CREATE TABLE "AiConfig" (
    "id" TEXT NOT NULL DEFAULT 'principal',
    "ligada" BOOLEAN NOT NULL DEFAULT false,
    "fornecedor" TEXT,
    "modelo" TEXT,
    "chaveCifrada" TEXT,
    "chaveFim" TEXT,
    "tetoLevantamentoCentavos" INTEGER,
    "tetoMensalCentavos" INTEGER,
    "lojas" JSONB NOT NULL DEFAULT '[]',
    "ultimoTesteEm" TIMESTAMP(3),
    "ultimoTesteResultado" TEXT,
    "ultimoTestePor" TEXT,
    "ultimoTesteFornecedor" TEXT,
    "ultimoTesteModelo" TEXT,
    "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiConfigMudanca" (
    "id" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "autorId" TEXT NOT NULL,
    "autorNome" TEXT NOT NULL,
    "campo" TEXT NOT NULL,
    "antes" TEXT,
    "depois" TEXT,

    CONSTRAINT "AiConfigMudanca_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiConfigMudanca_criadoEm_idx" ON "AiConfigMudanca"("criadoEm");
