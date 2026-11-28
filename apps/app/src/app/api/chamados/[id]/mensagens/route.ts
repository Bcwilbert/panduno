import { NextResponse, type NextRequest } from "next/server";
import { autorDoSuporte } from "@/lib/chamados/contexto";
import { corpoGrandeDemais, lerForm, origemValida, respostaDeErro } from "@/lib/chamados/requisicao";
import { responderChamado } from "@/lib/chamados/servico";

export const dynamic = "force-dynamic";

// A pessoa que abriu o chamado responde de volta (vira conversa).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!origemValida(req)) return NextResponse.json({ erro: "Origem não permitida." }, { status: 403 });
  const autor = await autorDoSuporte();
  if (!autor) return NextResponse.json({ erro: "Entre de novo para responder." }, { status: 401 });
  if (corpoGrandeDemais(req)) return NextResponse.json({ erro: "Os prints passaram do limite de 5 MB cada." }, { status: 413 });
  try {
    const { id } = await params;
    const { form, anexos } = await lerForm(req);
    await responderChamado(autor, id, form.get("texto"), anexos);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (e) {
    return respostaDeErro(e);
  }
}
