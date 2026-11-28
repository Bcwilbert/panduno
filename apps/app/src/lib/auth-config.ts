// Fica separado de auth.ts porque o proxy roda sem o Prisma.
export const PREFIXO_COOKIE = "panduno-app";
// Decisão do dono: 8 caracteres. Vale no convite, na redefinição e no Better Auth.
export const SENHA_MINIMA = 8;
export const SENHA_MAXIMA = 128;
