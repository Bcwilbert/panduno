// Falar com o suporte é um diálogo que abre por cima de qualquer página (components/suporte.tsx) e vira um chamado.
// O e-mail continua como saída de emergência: quando o envio não funciona ou a tela não tem loja para registrar o chamado.
export const EMAIL_SUPORTE = "contato@panduno.com.br";

export function hrefSuporte(nomeLoja?: string | null): string {
  const assunto = nomeLoja ? `Suporte Panduno — ${nomeLoja}` : "Suporte Panduno";
  return `mailto:${EMAIL_SUPORTE}?subject=${encodeURIComponent(assunto)}`;
}
