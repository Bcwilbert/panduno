-- Códigos do anúncio que trouxe o cadastro. Só acréscimo, tudo opcional: a versão anterior da central roda com estas colunas.
ALTER TABLE "Lead" ADD COLUMN "utmSource" TEXT,
ADD COLUMN "utmMedium" TEXT,
ADD COLUMN "utmCampaign" TEXT,
ADD COLUMN "utmContent" TEXT;
