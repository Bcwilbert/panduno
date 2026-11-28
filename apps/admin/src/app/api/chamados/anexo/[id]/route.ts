import { NextResponse, type NextRequest } from "next/server";
import { getSessao } from "@/lib/sessao";
import { podeVer } from "@/lib/permissoes";
import { lerAnexo } from "@/lib/chamados-dados";

export const dynamic = "force-dynamic";

// Print de um chamado, só para a equipe logada. Sem sessão ou sem perfil: 404, sem dizer se o anexo existe.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await getSessao();
  if (!sessao || !podeVer(sessao.role, "chamados")) return new NextResponse(null, { status: 404 });
  const { id } = await params;
  const a = await lerAnexo(id);
  if (!a) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(a.bytes), {
    headers: { "Content-Type": a.mime, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline" },
  });
}
