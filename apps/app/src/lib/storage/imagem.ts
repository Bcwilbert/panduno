// Validação e limpeza de foto enviada. O tipo vem dos bytes (nunca do nome nem do Content-Type que o navegador
// diz), só JPEG, PNG e WebP passam (nada de SVG/HTML executável) e os metadados (GPS, aparelho, data) saem.
// Do EXIF fica apenas a orientação do JPEG, para a foto não aparecer deitada.
export const TAMANHO_MAXIMO_FOTO = 8 * 1024 * 1024;

export class ImagemInvalida extends Error {}

export type ImagemLimpa = { mime: "image/jpeg" | "image/png" | "image/webp"; extensao: "jpg" | "png" | "webp"; dados: Buffer; removeuMetadados: boolean };

const ehJpeg = (b: Buffer) => b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const ehPng = (b: Buffer) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
const ehWebp = (b: Buffer) => b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP";

function orientacaoDoExif(app1: Buffer): number {
  // app1 = conteúdo do segmento (depois do tamanho): "Exif\0\0" + TIFF
  if (app1.length < 14 || app1.toString("latin1", 0, 4) !== "Exif") return 1;
  const tiff = app1.subarray(6);
  const le = tiff.toString("latin1", 0, 2) === "II";
  if (!le && tiff.toString("latin1", 0, 2) !== "MM") return 1;
  const u16 = (o: number) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o: number) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  try {
    const ifd = u32(4);
    const n = u16(ifd);
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12;
      if (u16(e) === 0x0112 && u16(e + 2) === 3) {
        const v = u16(e + 8);
        return v >= 1 && v <= 8 ? v : 1;
      }
    }
  } catch {
    return 1;
  }
  return 1;
}

function exifSoOrientacao(o: number): Buffer {
  const corpo = Buffer.from([0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]);
  const seg = Buffer.alloc(4 + corpo.length);
  seg[0] = 0xff;
  seg[1] = 0xe1;
  seg.writeUInt16BE(corpo.length + 2, 2);
  corpo.copy(seg, 4);
  return seg;
}

function limparJpeg(b: Buffer): { dados: Buffer; removeu: boolean } {
  const partes: Buffer[] = [b.subarray(0, 2)];
  let i = 2;
  let orientacao = 1;
  let removeu = false;
  let achouSos = false;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) throw new ImagemInvalida("Arquivo JPEG corrompido.");
    const marcador = b[i + 1];
    if (marcador === 0xff) {
      i++;
      continue;
    }
    if (marcador === 0xd9) break;
    if (marcador === 0x01 || (marcador >= 0xd0 && marcador <= 0xd8)) {
      partes.push(b.subarray(i, i + 2));
      i += 2;
      continue;
    }
    const tam = b.readUInt16BE(i + 2);
    if (tam < 2 || i + 2 + tam > b.length) throw new ImagemInvalida("Arquivo JPEG corrompido.");
    const seg = b.subarray(i, i + 2 + tam);
    if (marcador === 0xda) {
      partes.push(b.subarray(i));
      achouSos = true;
      break;
    }
    // APP1..APP13 e APP15 (Exif, XMP, Photoshop...) e comentários saem. APP0 (JFIF), APP14 (Adobe) e ICC (APP2) ficam.
    const descartar = (marcador >= 0xe1 && marcador <= 0xed) || marcador === 0xef || marcador === 0xfe;
    const icc = marcador === 0xe2 && seg.toString("latin1", 4, 15) === "ICC_PROFILE";
    if (marcador === 0xe1) orientacao = Math.max(orientacao, orientacaoDoExif(seg.subarray(4)));
    if (descartar && !icc) removeu = true;
    else partes.push(seg);
    i += 2 + tam;
  }
  if (!achouSos) throw new ImagemInvalida("Arquivo JPEG corrompido.");
  if (orientacao > 1) partes.splice(1, 0, exifSoOrientacao(orientacao));
  return { dados: Buffer.concat(partes), removeu };
}

const PNG_DESCARTAR = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME", "dSIG"]);
function limparPng(b: Buffer): { dados: Buffer; removeu: boolean } {
  const partes: Buffer[] = [b.subarray(0, 8)];
  let i = 8;
  let removeu = false;
  let primeiro = true;
  let fim = false;
  while (i + 12 <= b.length) {
    const tam = b.readUInt32BE(i);
    const tipo = b.toString("latin1", i + 4, i + 8);
    const total = 12 + tam;
    if (i + total > b.length) throw new ImagemInvalida("Arquivo PNG corrompido.");
    if (primeiro && tipo !== "IHDR") throw new ImagemInvalida("Arquivo PNG corrompido.");
    primeiro = false;
    if (PNG_DESCARTAR.has(tipo)) removeu = true;
    else partes.push(b.subarray(i, i + total));
    i += total;
    if (tipo === "IEND") {
      fim = true;
      break;
    }
  }
  if (!fim) throw new ImagemInvalida("Arquivo PNG corrompido.");
  return { dados: Buffer.concat(partes), removeu };
}

function limparWebp(b: Buffer): { dados: Buffer; removeu: boolean } {
  const partes: Buffer[] = [];
  let i = 12;
  let removeu = false;
  while (i + 8 <= b.length) {
    const tipo = b.toString("latin1", i, i + 4);
    const tam = b.readUInt32LE(i + 4);
    const total = 8 + tam + (tam % 2);
    if (i + 8 + tam > b.length) throw new ImagemInvalida("Arquivo WebP corrompido.");
    let chunk = b.subarray(i, Math.min(i + total, b.length));
    if (tipo === "EXIF" || tipo === "XMP ") removeu = true;
    else {
      if (tipo === "VP8X" && chunk.length >= 9) {
        chunk = Buffer.from(chunk);
        chunk[8] &= ~(0x08 | 0x04);
      }
      partes.push(chunk);
    }
    i += total;
  }
  if (partes.length === 0) throw new ImagemInvalida("Arquivo WebP corrompido.");
  const corpo = Buffer.concat(partes);
  const cab = Buffer.alloc(12);
  cab.write("RIFF", 0, "latin1");
  cab.writeUInt32LE(corpo.length + 4, 4);
  cab.write("WEBP", 8, "latin1");
  return { dados: Buffer.concat([cab, corpo]), removeu };
}

export function limparImagem(entrada: Buffer): ImagemLimpa {
  if (entrada.length === 0) throw new ImagemInvalida("O arquivo está vazio.");
  if (entrada.length > TAMANHO_MAXIMO_FOTO) throw new ImagemInvalida("A foto é grande demais. O máximo é 8 MB.");
  if (ehJpeg(entrada)) {
    const r = limparJpeg(entrada);
    return { mime: "image/jpeg", extensao: "jpg", dados: r.dados, removeuMetadados: r.removeu };
  }
  if (ehPng(entrada)) {
    const r = limparPng(entrada);
    return { mime: "image/png", extensao: "png", dados: r.dados, removeuMetadados: r.removeu };
  }
  if (ehWebp(entrada)) {
    const r = limparWebp(entrada);
    return { mime: "image/webp", extensao: "webp", dados: r.dados, removeuMetadados: r.removeu };
  }
  throw new ImagemInvalida("Esse arquivo não é uma foto aceita. Use JPEG, PNG ou WebP.");
}
