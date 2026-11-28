// Endereço público da Central (panduno.center), de onde a pessoa vê os planos. Configurável por CENTRAL_URL.
export function urlPlanos(): string {
  return `${(process.env.CENTRAL_URL ?? "https://panduno.center").replace(/\/$/, "")}/assinar`;
}
