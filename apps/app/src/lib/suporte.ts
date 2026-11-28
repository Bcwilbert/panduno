// Falar com o suporte, por enquanto, é e-mail (decisão do dono). Todas as telas usam este helper.
export const EMAIL_SUPORTE = "contato@panduno.com.br";

export function hrefSuporte(nomeLoja?: string | null): string {
  const assunto = nomeLoja ? `Suporte Panduno — ${nomeLoja}` : "Suporte Panduno";
  return `mailto:${EMAIL_SUPORTE}?subject=${encodeURIComponent(assunto)}`;
}
