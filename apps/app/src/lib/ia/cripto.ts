import { createDecipheriv } from "node:crypto";

// Abertura da chave da API de IA no servidor do app (ADR 0001). O Center cifrou com AES-256-GCM, IA_ENCRYPTION_KEY e
// os dados associados (AAD) "panduno:ia:v1:<fornecedor>"; o worker só copiou o texto. Aqui a verificação de autenticidade
// do GCM roda antes de qualquer uso: um byte alterado, outro contexto, outro fornecedor (chave da OpenAI guardada como
// da Anthropic) ou outra chave de cifra = recusa.
// Só abre, nunca cifra. Mesmo formato e mesmo AAD de apps/admin/src/lib/ia/cripto.ts.
export const AAD_IA = "panduno:ia:v1";
export const aadDoFornecedor = (fornecedor: string) => `${AAD_IA}:${fornecedor}`;
const VERSAO = "ia1";

function chaveDeCifra(): Buffer | null {
  const b64 = process.env.IA_ENCRYPTION_KEY;
  if (!b64) return null;
  const k = Buffer.from(b64, "base64");
  return k.length === 32 && !k.every((b) => b === 0) ? k : null;
}

export const cifraIaDisponivel = (): boolean => chaveDeCifra() !== null;

// Devolve a chave aberta ou null. Nunca lança e nunca diz por que falhou além do "não abriu": quem chama trata como
// "indisponível", sem log do texto cifrado nem do erro.
export function abrirChaveIa(valor: string, fornecedor: string): string | null {
  const k = chaveDeCifra();
  if (!k) return null;
  try {
    const partes = valor.split(":");
    const [versao, iv, tag, dados] = partes;
    if (partes.length !== 4 || versao !== VERSAO || !iv || !tag || !dados) return null;
    // Tag de autenticação com os 16 bytes inteiros: tag cortada não abre.
    const d = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64"), { authTagLength: 16 });
    d.setAAD(Buffer.from(aadDoFornecedor(fornecedor), "utf8"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(dados, "base64")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
