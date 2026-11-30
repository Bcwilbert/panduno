// Roda uma vez quando o servidor do app sobe (Next.js). Só o aviso do fornecedor de IA simulado.
import { avisoDoSimulado } from "@/lib/ia/aviso-simulado";

export function register() {
  const aviso = avisoDoSimulado();
  if (aviso) console.warn(aviso);
}
