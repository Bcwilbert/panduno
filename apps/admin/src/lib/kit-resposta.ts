import { readFile } from "node:fs/promises";
import { NextResponse, type NextRequest } from "next/server";
import { consultarKit } from "@/lib/kit";
import { registrarErro } from "@/lib/log";
import { caminhoDoItem, itemPago, type Item } from "@/lib/produtos";

export const textoSimples = (mensagem: string, status: number) =>
  new NextResponse(mensagem, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

// Porta única dos arquivos (downloads e página de comandos): só responde com o que está pago nesta compra.
export async function abrirItem(req: NextRequest, id: string, nome: string | undefined, cabecalhos: (i: Item) => Record<string, string>) {
  const { estado, produtos } = await consultarKit(req.nextUrl.searchParams.get("session_id") ?? "", req.headers);
  if (estado === "indisponivel") return textoSimples("Não conseguimos conferir a compra agora. Tente de novo em alguns minutos.", 503);
  if (estado !== "paga") return textoSimples("Não encontramos uma compra paga neste endereço. Abra o link que enviamos por e-mail.", 404);

  try {
    const item = await itemPago(produtos, id, nome);
    if (!item) return textoSimples("Este arquivo não faz parte desta compra. Abra o link que enviamos por e-mail.", 404);
    return new NextResponse(new Uint8Array(await readFile(/* turbopackIgnore: true */ caminhoDoItem(item))), {
      headers: { ...cabecalhos(item), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" },
    });
  } catch (e) {
    registrarErro(`[kit] arquivo "${id}" não pôde ser lido:`, e);
    return textoSimples("O arquivo não está disponível agora. Tente de novo em alguns minutos ou escreva para contato@panduno.com.br.", 503);
  }
}
