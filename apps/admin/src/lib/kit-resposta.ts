import { open } from "node:fs/promises";
import { Readable } from "node:stream";
import type { ReadableStream } from "node:stream/web";
import { NextResponse, type NextRequest } from "next/server";
import { consultarKit } from "@/lib/kit";
import { registrarErro } from "@/lib/log";
import { caminhoDoItem, itemPago, type Item } from "@/lib/produtos";

const textoSimples = (mensagem: string, status: number) =>
  new NextResponse(mensagem, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

// Porta única dos arquivos (downloads e páginas de comandos): só responde com o que está pago nesta compra.
export async function abrirItem(req: NextRequest, id: string, nome: string | undefined, cabecalhos: (i: Item) => Record<string, string>, comoPagina = false) {
  const { estado, produtos } = await consultarKit(req.nextUrl.searchParams.get("session_id") ?? "", req.headers);
  if (estado === "indisponivel") return textoSimples("Não conseguimos conferir a compra agora. Tente de novo em alguns minutos.", 503);
  if (estado !== "paga") return textoSimples("Não encontramos uma compra paga neste endereço. Abra o link que enviamos por e-mail.", 404);

  try {
    const item = await itemPago(produtos, id, nome);
    if (!item) return textoSimples("Este arquivo não faz parte desta compra. Abra o link que enviamos por e-mail.", 404);
    // Página de comandos não é download: só abre no endereço dela, com a trava de rede.
    if (!!item.pagina !== comoPagina) return textoSimples("Arquivo não encontrado.", 404);
    // Em fluxo: há arquivo de dezenas de MB, que não pode ir inteiro para a memória. Abrir antes de responder mantém o 503.
    const arquivo = await open(/* turbopackIgnore: true */ caminhoDoItem(item));
    const { size } = await arquivo.stat();
    // HEAD não lê o corpo, e um fluxo sem leitura deixaria o arquivo aberto.
    if (req.method === "HEAD") await arquivo.close();
    const corpo = req.method === "HEAD" ? null : (Readable.toWeb(arquivo.createReadStream()) as ReadableStream<Uint8Array> as unknown as BodyInit);
    return new NextResponse(corpo, {
      headers: { ...cabecalhos(item), "Content-Length": String(size), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" },
    });
  } catch (e) {
    registrarErro(`[kit] arquivo "${id}" não pôde ser lido:`, e);
    return textoSimples("O arquivo não está disponível agora. Tente de novo em alguns minutos ou escreva para contato@panduno.com.br.", 503);
  }
}

const MIMES: Record<string, string> = {
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
};

// Download: confere a compra de novo, porque este endereço pode ser aberto sem passar pela página.
export const baixarItem = (req: NextRequest, id: string) =>
  abrirItem(req, id, req.nextUrl.searchParams.get("nome") ?? undefined, ({ baixarComo }) => ({
    "Content-Type": MIMES[baixarComo.slice(baixarComo.lastIndexOf(".")).toLowerCase()],
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(baixarComo).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
  }));

// Nenhum pedido de rede sai da página: ela traz fontes, imagens e código dentro do próprio arquivo. Sem "sandbox", que
// tiraria dela a memória do navegador, onde ficam os campos preenchidos.
const TRAVA_DE_REDE = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data:",
  "font-src data:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join("; ");

// Página de comandos de um produto. O endereço traz a compra e pode ficar nos favoritos.
export const abrirPagina = (req: NextRequest, id: string) =>
  abrirItem(req, id, undefined, () => ({ "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": TRAVA_DE_REDE }), true);
