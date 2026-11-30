-- AlterTable
ALTER TABLE "OnboardingConversa" ADD COLUMN     "blocoEmConferencia" TEXT,
ADD COLUMN     "itemEmPergunta" TEXT;

-- AlterTable
ALTER TABLE "OnboardingMensagem" ADD COLUMN     "modelo" TEXT,
ADD COLUMN     "versaoRoteiro" TEXT;

-- CreateTable
CREATE TABLE "OnboardingFato" (
    "item" TEXT NOT NULL,
    "valor" TEXT,
    "situacao" TEXT NOT NULL,
    "mensagemId" TEXT,
    "trecho" TEXT,
    "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OnboardingFato_pkey" PRIMARY KEY ("item"),
    CONSTRAINT "OnboardingFato_situacao" CHECK ("situacao" IN ('INFORMADO', 'A_CONFIRMAR', 'CONFIRMADO', 'NAO_INFORMADO'))
);
