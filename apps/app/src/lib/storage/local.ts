import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { ChaveInvalida, type ArmazenamentoPrivado } from "./tipos";

const ID_LOJA = /^[A-Za-z0-9_-]{3,64}$/;
const SEGMENTO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export const VALIDADE_PADRAO_SEGUNDOS = 60;

function segredoDeAssinatura(): Buffer {
  const b64 = process.env.MEDIA_SIGNING_KEY;
  if (!b64) throw new Error("MEDIA_SIGNING_KEY não está definida.");
  const k = Buffer.from(b64, "base64");
  if (k.length < 32) throw new Error("MEDIA_SIGNING_KEY precisa ter ao menos 32 bytes em base64.");
  return k;
}

const assinar = (tenantId: string, chave: string, exp: number) =>
  createHmac("sha256", segredoDeAssinatura()).update(`${tenantId}\n${chave}\n${exp}`).digest("base64url");

// Confere assinatura e validade. Não autoriza ninguém: quem serve o arquivo ainda confere sessão e vínculo.
export function verificarAssinatura(tenantId: string, chave: string, exp: number, sig: string, agora = Date.now()): boolean {
  if (!Number.isFinite(exp) || exp * 1000 < agora) return false;
  const esperado = Buffer.from(assinar(tenantId, chave, exp));
  const recebido = Buffer.from(sig);
  return esperado.length === recebido.length && timingSafeEqual(esperado, recebido);
}

export class ArmazenamentoLocal implements ArmazenamentoPrivado {
  constructor(
    private readonly raiz: string,
    private readonly urlBase = "/api/media",
  ) {}

  // Valida o id da loja e cada segmento da chave e confirma que o caminho final continua dentro da pasta da loja.
  private caminho(tenantId: string, chave: string) {
    if (!ID_LOJA.test(tenantId)) throw new ChaveInvalida("Identificador de loja inválido.");
    const partes = chave.split("/");
    if (partes.some((p) => !SEGMENTO.test(p) || p === "." || p === ".." || p.endsWith(".meta"))) {
      throw new ChaveInvalida("Chave de objeto inválida.");
    }
    const base = path.resolve(this.raiz, tenantId);
    const alvo = path.resolve(base, ...partes);
    if (!alvo.startsWith(base + path.sep)) throw new ChaveInvalida("Chave de objeto fora da pasta da loja.");
    return alvo;
  }

  async gravar(tenantId: string, chave: string, dados: Buffer, contentType: string) {
    const alvo = this.caminho(tenantId, chave);
    await mkdir(path.dirname(alvo), { recursive: true });
    await writeFile(alvo, dados);
    await writeFile(`${alvo}.meta`, JSON.stringify({ contentType }));
  }

  async ler(tenantId: string, chave: string) {
    const alvo = this.caminho(tenantId, chave);
    try {
      const dados = await readFile(alvo);
      let contentType = "application/octet-stream";
      try {
        contentType = JSON.parse(await readFile(`${alvo}.meta`, "utf8")).contentType ?? contentType;
      } catch {}
      return { dados, contentType };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }

  async apagar(tenantId: string, chave: string) {
    const alvo = this.caminho(tenantId, chave);
    await rm(alvo, { force: true });
    await rm(`${alvo}.meta`, { force: true });
  }

  async listar(tenantId: string) {
    if (!ID_LOJA.test(tenantId)) throw new ChaveInvalida("Identificador de loja inválido.");
    const saida: string[] = [];
    const varrer = async (dir: string, prefixo: string) => {
      let itens;
      try {
        itens = await readdir(dir, { withFileTypes: true });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") return;
        throw e;
      }
      for (const i of itens) {
        if (i.isDirectory()) await varrer(path.join(dir, i.name), `${prefixo}${i.name}/`);
        else if (!i.name.endsWith(".meta")) saida.push(`${prefixo}${i.name}`);
      }
    };
    await varrer(path.resolve(this.raiz, tenantId), "");
    return saida.sort();
  }

  async urlAssinada(tenantId: string, chave: string, validadeSegundos = VALIDADE_PADRAO_SEGUNDOS) {
    this.caminho(tenantId, chave);
    const exp = Math.floor(Date.now() / 1000) + validadeSegundos;
    return `${this.urlBase}/${tenantId}/${chave}?exp=${exp}&sig=${assinar(tenantId, chave, exp)}`;
  }
}
