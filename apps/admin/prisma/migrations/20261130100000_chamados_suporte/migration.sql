-- CreateEnum
CREATE TYPE "TipoChamado" AS ENUM ('PROBLEMA', 'DUVIDA', 'SUGESTAO');

-- CreateEnum
CREATE TYPE "StatusChamado" AS ENUM ('ABERTO', 'EM_ANDAMENTO', 'RESPONDIDO', 'RESOLVIDO');

-- CreateEnum
CREATE TYPE "AutorChamado" AS ENUM ('CLIENTE', 'EQUIPE');

-- CreateTable
CREATE TABLE "SupportTicket" (
    "id" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "tenantId" TEXT NOT NULL,
    "identityId" TEXT NOT NULL,
    "nomeAutor" TEXT NOT NULL,
    "emailAutor" TEXT NOT NULL,
    "papelAutor" TEXT NOT NULL,
    "nomeLoja" TEXT NOT NULL,
    "tipo" "TipoChamado" NOT NULL,
    "assunto" TEXT,
    "pagina" TEXT NOT NULL,
    "userAgent" TEXT,
    "viewport" TEXT,
    "status" "StatusChamado" NOT NULL DEFAULT 'ABERTO',
    "statusAtualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lidoPelaEquipeEm" TIMESTAMP(3),
    "pendenteParaApp" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportMessage" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "autor" "AutorChamado" NOT NULL,
    "nomeAutor" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sincronizadoEm" TIMESTAMP(3),

    CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportAttachment" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "largura" INTEGER NOT NULL,
    "altura" INTEGER NOT NULL,
    "bytes" BYTEA NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SupportTicket_numero_key" ON "SupportTicket"("numero");

-- CreateIndex
CREATE INDEX "SupportTicket_status_atualizadoEm_idx" ON "SupportTicket"("status", "atualizadoEm");

-- CreateIndex
CREATE INDEX "SupportTicket_lidoPelaEquipeEm_idx" ON "SupportTicket"("lidoPelaEquipeEm");

-- CreateIndex
CREATE INDEX "SupportTicket_pendenteParaApp_idx" ON "SupportTicket"("pendenteParaApp");

-- CreateIndex
CREATE INDEX "SupportTicket_tenantId_idx" ON "SupportTicket"("tenantId");

-- CreateIndex
CREATE INDEX "SupportMessage_ticketId_criadoEm_idx" ON "SupportMessage"("ticketId", "criadoEm");

-- CreateIndex
CREATE INDEX "SupportMessage_autor_sincronizadoEm_idx" ON "SupportMessage"("autor", "sincronizadoEm");

-- CreateIndex
CREATE INDEX "SupportAttachment_messageId_idx" ON "SupportAttachment"("messageId");

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "TenantRegistry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportAttachment" ADD CONSTRAINT "SupportAttachment_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "SupportMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

