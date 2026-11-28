import type { FotoDoItem, VereditoDecidido } from "./tipos";

// Política PHOTO_AI do kit, com revisão humana no lugar da IA: menos que o mínimo, foto ainda sem decisão ou
// parecer "inconclusivo" deixam o conjunto INCONCLUSIVE. Com todas decididas, uma reprovação reprova.
export function vereditoDeFotos(fotos: FotoDoItem[], minimo = 1): VereditoDecidido {
  if (!Number.isSafeInteger(minimo) || minimo < 0) throw new Error("Quantidade mínima de fotos inválida.");
  if (fotos.length < minimo || fotos.some((f) => f.parecer === null || f.parecer === "INCONCLUSIVE")) return "INCONCLUSIVE";
  if (fotos.length === 0) return "PASSED";
  return fotos.every((f) => f.parecer === "PASSED") ? "PASSED" : "FAILED";
}
