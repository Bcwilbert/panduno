import { NextResponse, type NextRequest } from "next/server";
import { autorDoSuporte } from "@/lib/chamados/contexto";
import { lerAnexo } from "@/lib/chamados/servico";

export const dynamic = "force-dynamic";

// Print de um chamado. Só quem pode ver o chamado (quem abriu, ou o titular da mesma loja) recebe a imagem;
// qualquer outro caso responde 404, sem dizer se o anexo existe.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const naoEncontrado = () => new NextResponse(null, { status: 404 });
  const autor = await autorDoSuporte();
  if (!autor) return naoEncontrado();
  const { id } = await params;
  const a = await lerAnexo(autor, id);
  if (!a) return naoEncontrado();
  return new NextResponse(new Uint8Array(a.bytes), {
    headers: { "Content-Type": a.mime, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline" },
  });
}
