import { NextResponse, type NextRequest } from "next/server";
import { getSessao } from "@/lib/sessao";
import { prisma } from "@/lib/db";
import { armazenamento } from "@/lib/storage";
import { verificarAssinatura } from "@/lib/storage/local";
import { ChaveInvalida } from "@/lib/storage/tipos";

export const dynamic = "force-dynamic";

// Serve mídia privada. Duas barreiras: a pessoa precisa ter vínculo ativo COM A LOJA da URL, e a URL precisa
// ter assinatura válida e dentro do prazo. Qualquer falha responde 404, sem dizer se o objeto existe.
export async function GET(req: NextRequest, { params }: { params: Promise<{ tenantId: string; chave: string[] }> }) {
  const { tenantId, chave } = await params;
  const naoEncontrado = () => new NextResponse(null, { status: 404 });
  const sessao = await getSessao();
  if (!sessao) return naoEncontrado();
  const vinculo = await prisma.tenantMembership.findFirst({ where: { tenantId, identityId: sessao.identityId, estado: "ATIVO" }, select: { id: true } });
  if (!vinculo) return naoEncontrado();
  const caminho = chave.join("/");
  const exp = Number(req.nextUrl.searchParams.get("exp"));
  const sig = req.nextUrl.searchParams.get("sig") ?? "";
  if (!verificarAssinatura(tenantId, caminho, exp, sig)) return naoEncontrado();
  try {
    const obj = await armazenamento().ler(tenantId, caminho);
    if (!obj) return naoEncontrado();
    return new NextResponse(new Uint8Array(obj.dados), {
      headers: { "Content-Type": obj.contentType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (e) {
    if (e instanceof ChaveInvalida) return naoEncontrado();
    throw e;
  }
}
