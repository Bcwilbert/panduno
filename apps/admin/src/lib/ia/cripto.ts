import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// Cifra da chave da API de IA (ADR 0001). AES-256-GCM com uma chave própria, IA_ENCRYPTION_KEY, que existe só no
// Center e no app (nunca no worker, que só copia o texto cifrado). Os dados associados (AAD) amarram o texto cifrado
// a este uso E ao fornecedor: "panduno:ia:v1:<fornecedor>". A chave da OpenAI, guardada ao lado de "anthropic" por
// qualquer caminho (corrida, edição manual, cópia errada), simplesmente não abre.
// Formato: ia1:<iv>:<tag>:<texto cifrado>, em base64, exatamente 4 partes. O app usa o mesmo formato e o mesmo AAD.
export const AAD_IA = "panduno:ia:v1";
export const aadDoFornecedor = (fornecedor: string) => `${AAD_IA}:${fornecedor}`;
const VERSAO = "ia1";

function chave(): Buffer {
  const b64 = process.env.IA_ENCRYPTION_KEY;
  if (!b64) throw new Error("IA_ENCRYPTION_KEY não está definida.");
  const k = Buffer.from(b64, "base64");
  if (k.length !== 32) throw new Error("IA_ENCRYPTION_KEY precisa ter 32 bytes em base64 (openssl rand -base64 32).");
  if (k.every((b) => b === 0)) throw new Error("IA_ENCRYPTION_KEY não pode ser só zeros.");
  // O ADR pede uma chave diferente da que cifra as chaves da Stripe.
  const stripe = process.env.SETTINGS_ENCRYPTION_KEY;
  if (stripe && Buffer.from(stripe, "base64").equals(k)) throw new Error("IA_ENCRYPTION_KEY precisa ser diferente da SETTINGS_ENCRYPTION_KEY.");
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

export function cifrarChaveIa(texto: string, fornecedor: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chave(), iv);
  c.setAAD(Buffer.from(aadDoFornecedor(fornecedor), "utf8"));
  const dados = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return [VERSAO, iv.toString("base64"), c.getAuthTag().toString("base64"), dados.toString("base64")].join(":");
}

export function decifrarChaveIa(valor: string, fornecedor: string): string {
  const partes = valor.split(":");
  const [versao, iv, tag, dados] = partes;
  if (partes.length !== 4 || versao !== VERSAO || !iv || !tag || !dados) throw new Error("Formato de chave cifrada desconhecido.");
  // Tag de autenticação com os 16 bytes inteiros: tag cortada não abre.
  const d = createDecipheriv("aes-256-gcm", chave(), Buffer.from(iv, "base64"), { authTagLength: 16 });
  d.setAAD(Buffer.from(aadDoFornecedor(fornecedor), "utf8"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(dados, "base64")), d.final()]).toString("utf8");
}

// Para a tela e a validação: a chave salva ainda abre com a IA_ENCRYPTION_KEY de agora e o fornecedor salvo?
export function chaveLegivel(valor: string | null | undefined, fornecedor: string | null | undefined): boolean {
  if (!valor || !fornecedor) return false;
  try {
    decifrarChaveIa(valor, fornecedor);
    return true;
  } catch {
    return false;
  }
}
