-- Planos com fidelidade (anual e semestral cobrados mês a mês, com permanência mínima).
ALTER TABLE "Plan" ADD COLUMN "fidelidadeMeses" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Subscription" ADD COLUMN "fidelidadeAte" TIMESTAMP(3);
