-- AlterTable
ALTER TABLE "OnboardingConversa" ADD COLUMN     "retratoConfirmadoEm" TIMESTAMP(3),
ADD COLUMN     "resumo" JSONB,
ADD COLUMN     "resumoFonte" TEXT;

-- AlterTable
ALTER TABLE "OnboardingFato" ADD COLUMN     "valorProposto" TEXT,
ADD COLUMN     "trechoProposto" TEXT,
ADD COLUMN     "mensagemIdProposto" TEXT;
