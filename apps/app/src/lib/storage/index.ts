import { ArmazenamentoLocal } from "./local";
import type { ArmazenamentoPrivado } from "./tipos";

export type { ArmazenamentoPrivado } from "./tipos";

// Ponto único de troca: para S3/MinIO, devolva aqui a outra implementação (ex.: STORAGE_DRIVER=s3).
let instancia: ArmazenamentoPrivado | null = null;

export function armazenamento(): ArmazenamentoPrivado {
  if (!instancia) {
    const raiz = process.env.MEDIA_ROOT;
    if (!raiz) throw new Error("MEDIA_ROOT não está definida.");
    instancia = new ArmazenamentoLocal(raiz);
  }
  return instancia;
}
