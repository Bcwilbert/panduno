import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// Cifra da chave da API de IA (ADR 0001). AES-256-GCM com uma chave própria, IA_ENCRYPTION_KEY, que existe só no
// Center e no app (nunca no worker, que só copia o texto cifrado). Os dados associados (AAD) amarram o texto cifrado
// a este uso: um valor cifrado para outra coisa não abre aqui, e este não abre em outro lugar.
// Formato: ia1:<iv>:<tag>:<texto cifrado>, em base64. O app usa o mesmo formato e o mesmo AAD para abrir.
export const AAD_IA = "panduno:ia:v1";
const VERSAO = "ia1";

function chave(): Buffer {
  const b64 = process.env.IA_ENCRYPTION_KEY;
  if (!b64) throw new Error("IA_ENCRYPTION_KEY não está definida.");
  const k = Buffer.from(b64, "base64");
  if (k.length !== 32) throw new Error("IA_ENCRYPTION_KEY precisa ter 32 bytes em base64 (openssl rand -base64 32).");
  return k;
}

export function cifraIaDisponivel(): boolean {
  try {
    chave();
    return true;
  } catch {
    return false;
  }
}

export function cifrarChaveIa(texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chave(), iv);
  c.setAAD(Buffer.from(AAD_IA, "utf8"));
  const dados = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return [VERSAO, iv.toString("base64"), c.getAuthTag().toString("base64"), dados.toString("base64")].join(":");
}

export function decifrarChaveIa(valor: string): string {
  const [versao, iv, tag, dados] = valor.split(":");
  if (versao !== VERSAO || !iv || !tag || !dados) throw new Error("Formato de chave cifrada desconhecido.");
  const d = createDecipheriv("aes-256-gcm", chave(), Buffer.from(iv, "base64"));
  d.setAAD(Buffer.from(AAD_IA, "utf8"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(dados, "base64")), d.final()]).toString("utf8");
}
