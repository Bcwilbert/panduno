import { z } from "zod";

// Código de anúncio que chega pelo endereço do site, que é público: qualquer um escreve nele.
// O que foge da regra vira null, sem recusar o cadastro. A mesma regra está em apps/landing/origem.js.
export const codigoOrigem = z
  .unknown()
  .optional()
  .transform((v) => (typeof v === "string" && /^[a-z0-9_-]{1,80}$/.test(v) ? v : null));
