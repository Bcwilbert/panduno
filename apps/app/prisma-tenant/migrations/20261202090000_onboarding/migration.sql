-- CreateTable
CREATE TABLE "OnboardingConversa" (
    "id" TEXT NOT NULL DEFAULT 'principal',
    "estado" TEXT NOT NULL,
    "apresentadaEm" TIMESTAMP(3),
    "versaoAviso" TEXT,
    "cienciaFornecedor" TEXT,
    "cienciaEm" TIMESTAMP(3),
    "cienciaPor" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OnboardingConversa_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OnboardingConversa_linha_unica" CHECK ("id" = 'principal'),
    CONSTRAINT "OnboardingConversa_estado" CHECK ("estado" IN ('PENDENTE', 'EM_ANDAMENTO', 'CONCLUIDO', 'DISPENSADO'))
);

-- CreateTable
CREATE TABLE "OnboardingCiencia" (
    "id" TEXT NOT NULL,
    "identityId" TEXT NOT NULL,
    "versaoAviso" TEXT NOT NULL,
    "fornecedor" TEXT NOT NULL,
    "em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OnboardingCiencia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OnboardingMensagem" (
    "id" TEXT NOT NULL,
    "autor" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "identityId" TEXT,
    "chaveTurno" TEXT,
    "respostaDe" TEXT,
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "processandoAte" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OnboardingMensagem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OnboardingMensagem_autor" CHECK ("autor" IN ('TITULAR', 'PANDUNO'))
);

-- CreateIndex
CREATE UNIQUE INDEX "OnboardingMensagem_chaveTurno_key" ON "OnboardingMensagem"("chaveTurno");

-- CreateIndex
CREATE UNIQUE INDEX "OnboardingMensagem_respostaDe_key" ON "OnboardingMensagem"("respostaDe");

-- CreateIndex
CREATE INDEX "OnboardingMensagem_criadoEm_idx" ON "OnboardingMensagem"("criadoEm");
