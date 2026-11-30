-- Recusa por teto (ajuste do QA no ticket 04): a chamada que não coube anota quanto precisaria, para o Center marcar
-- "Teto atingido" mesmo com o consumo abaixo de 100%.
ALTER TABLE "IaSaldoLoja" ADD COLUMN "recusaNecessarioMicro" BIGINT,
ADD COLUMN "recusadoEm" TIMESTAMP(3),
ADD COLUMN "recusaPendente" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "IaSaldoMes" ADD COLUMN "recusaNecessarioMicro" BIGINT,
ADD COLUMN "recusadoEm" TIMESTAMP(3),
ADD COLUMN "recusaPendente" BOOLEAN NOT NULL DEFAULT false;
