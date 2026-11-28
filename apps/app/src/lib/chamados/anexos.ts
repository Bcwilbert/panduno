// Prints do chamado: tipo conferido pelos bytes, metadados (EXIF/GPS) removidos, tamanho e dimensões lidos do próprio arquivo.
import { ImagemInvalida, limparImagem, type ImagemLimpa } from "@/lib/storage/imagem";

export const MAX_ANEXOS = 3;
export const MAX_BYTES_ANEXO = 5 * 1024 * 1024;
export const MAX_LADO = 12000;

export type AnexoPronto = { mime: ImagemLimpa["mime"]; tamanho: number; largura: number; altura: number; bytes: Buffer };

export function dimensoes(b: Buffer, mime: ImagemLimpa["mime"]): { largura: number; altura: number } | null {
  try {
    if (mime === "image/png") return { largura: b.readUInt32BE(16), altura: b.readUInt32BE(20) };
    if (mime === "image/jpeg") {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) return null;
        const m = b[i + 1];
        if (m === 0xff) {
          i++;
          continue;
        }
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { altura: b.readUInt16BE(i + 5), largura: b.readUInt16BE(i + 7) };
        i += 2 + b.readUInt16BE(i + 2);
      }
      return null;
    }
    const tipo = b.toString("latin1", 12, 16);
    if (tipo === "VP8X") return { largura: 1 + b.readUIntLE(24, 3), altura: 1 + b.readUIntLE(27, 3) };
    if (tipo === "VP8L") {
      const v = b.readUInt32LE(21);
      return { largura: (v & 0x3fff) + 1, altura: ((v >> 14) & 0x3fff) + 1 };
    }
    if (tipo === "VP8 ") return { largura: b.readUInt16LE(26) & 0x3fff, altura: b.readUInt16LE(28) & 0x3fff };
  } catch {
    return null;
  }
  return null;
}

export function prepararAnexo(entrada: Buffer): AnexoPronto {
  if (entrada.length > MAX_BYTES_ANEXO) throw new ImagemInvalida("Cada print pode ter até 5 MB.");
  const limpa = limparImagem(entrada);
  const d = dimensoes(limpa.dados, limpa.mime);
  if (!d || d.largura < 1 || d.altura < 1) throw new ImagemInvalida("Não foi possível ler essa imagem. Tente outro print.");
  if (d.largura > MAX_LADO || d.altura > MAX_LADO) throw new ImagemInvalida("A imagem é grande demais. Reduza o tamanho do print.");
  return { mime: limpa.mime, tamanho: limpa.dados.length, largura: d.largura, altura: d.altura, bytes: limpa.dados };
}

export function prepararAnexos(arquivos: Buffer[]): AnexoPronto[] {
  if (arquivos.length > MAX_ANEXOS) throw new ImagemInvalida(`Anexe no máximo ${MAX_ANEXOS} prints.`);
  return arquivos.map(prepararAnexo);
}
