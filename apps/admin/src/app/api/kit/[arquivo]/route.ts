import { NextResponse, type NextRequest } from "next/server";
import { ARQUIVOS_KIT, consultarKit, lerArquivoKit, type ArquivoKit } from "@/lib/kit";
import { registrarErro } from "@/lib/log";

export const dynamic = "force-dynamic";

const texto = (mensagem: string, status: number) =>
  new NextResponse(mensagem, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

// Download do kit: confere a compra de novo, porque este endereço pode ser aberto sem passar pela página.
export async function GET(req: NextRequest, { params }: { params: Promise<{ arquivo: string }> }) {
  const { arquivo } = await params;
  if (!Object.hasOwn(ARQUIVOS_KIT, arquivo)) return texto("Arquivo não encontrado.", 404);
  const qual = arquivo as ArquivoKit;

  const estado = await consultarKit(req.nextUrl.searchParams.get("session_id") ?? "", req.headers);
  if (estado === "indisponivel") return texto("Não conseguimos conferir a compra agora. Tente de novo em alguns minutos.", 503);
  if (estado !== "paga") return texto("Não encontramos uma compra paga neste endereço. Abra o link que enviamos por e-mail.", 404);

  try {
    const { nome, mime } = ARQUIVOS_KIT[qual];
    return new NextResponse(new Uint8Array(await lerArquivoKit(qual)), {
      headers: {
        "Content-Type": mime,
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nome)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (e) {
    registrarErro(`[kit] arquivo "${qual}" não pôde ser lido:`, e);
    return texto("O arquivo não está disponível agora. Tente de novo em alguns minutos ou escreva para contato@panduno.com.br.", 503);
  }
}
