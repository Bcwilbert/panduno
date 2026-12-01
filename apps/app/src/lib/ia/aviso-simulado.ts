// Aviso no log quando o fornecedor de IA simulado está ligado (critério "Herdado do 08" do ticket 09). Ligado por engano
// em produção, o simulado responderia em silêncio no lugar do fornecedor; o app e o worker escrevem isto ao subir.
export function avisoDoSimulado(ambiente: Record<string, string | undefined> = process.env): string | null {
  if (ambiente.IA_FORNECEDOR_SIMULADO !== "ligado") return null;
  const roteiro = ambiente.IA_SIMULADO_ROTEIRO ? " Os passos vêm do arquivo de IA_SIMULADO_ROTEIRO." : "";
  return `[ia] ATENÇÃO: fornecedor de IA SIMULADO ligado (IA_FORNECEDOR_SIMULADO=ligado). Nenhuma chamada vai ao fornecedor de verdade.${roteiro} Nunca ligue em produção.`;
}
