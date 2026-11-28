import { NextResponse, type NextRequest } from "next/server";
import { autorDoSuporte } from "@/lib/chamados/contexto";
import { corpoGrandeDemais, lerForm, origemValida, respostaDeErro } from "@/lib/chamados/requisicao";
import { validarNovoChamado, codigoDoChamado } from "@/lib/chamados/regras";
import { abrirChamado } from "@/lib/chamados/servico";

export const dynamic = "force-dynamic";

// Abre um chamado pelo diálogo "Falar com o suporte". Quem é a pessoa e qual é a loja vêm da sessão e do vínculo;
// do navegador só chegam o texto, os prints, a página em que ela estava e o tamanho da tela.
export async function POST(req: NextRequest) {
  if (!origemValida(req)) return NextResponse.json({ erro: "Origem não permitida." }, { status: 403 });
  const autor = await autorDoSuporte();
  if (!autor) return NextResponse.json({ erro: "Entre de novo para falar com o suporte." }, { status: 401 });
  if (corpoGrandeDemais(req)) return NextResponse.json({ erro: "Os prints passaram do limite de 5 MB cada." }, { status: 413 });
  try {
    const { form, anexos } = await lerForm(req);
    const dados = validarNovoChamado({
      tipo: form.get("tipo"),
      assunto: form.get("assunto"),
      descricao: form.get("descricao"),
      pagina: form.get("pagina"),
      viewport: form.get("viewport"),
    });
    const t = await abrirChamado(autor, dados, anexos, req.headers.get("user-agent"));
    return NextResponse.json({ id: t.id, codigo: codigoDoChamado(t.numero) }, { status: 201 });
  } catch (e) {
    return respostaDeErro(e);
  }
}
