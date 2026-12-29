-- Gasto em campanha e conteúdos publicados de cada produto, um registro por dia. Só acréscimo: a versão anterior da central
-- não usa esta tabela.
CREATE TABLE "ProdutoDia" (
    "produto" TEXT NOT NULL,
    "dia" TEXT NOT NULL,
    "gastoCentavos" INTEGER NOT NULL,
    "conteudos" INTEGER NOT NULL,
    "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProdutoDia_pkey" PRIMARY KEY ("produto","dia")
);
