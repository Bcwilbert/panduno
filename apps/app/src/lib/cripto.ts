import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// AES-256-GCM. Formato guardado: v1:<iv>:<tag>:<texto cifrado>, tudo em base64.
function chave(): Buffer {
  const b64 = process.env.CONNECTION_ENCRYPTION_KEY;
  if (!b64) throw new Error("CONNECTION_ENCRYPTION_KEY não está definida.");
  const k = Buffer.from(b64, "base64");
  if (k.length !== 32) throw new Error("CONNECTION_ENCRYPTION_KEY precisa ter 32 bytes em base64 (openssl rand -base64 32).");
  return k;
}

export function cifraDisponivel(): boolean {
  try {
    chave();
    return true;
  } catch {
    return false;
  }
}

export function cifrar(texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chave(), iv);
  const dados = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), dados.toString("base64")].join(":");
}

export function decifrar(valor: string): string {
  const [versao, iv, tag, dados] = valor.split(":");
  if (versao !== "v1" || !iv || !tag || !dados) throw new Error("Formato de valor cifrado desconhecido.");
  const d = createDecipheriv("aes-256-gcm", chave(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(dados, "base64")), d.final()]).toString("utf8");
}
