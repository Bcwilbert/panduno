import { NextResponse, type NextRequest } from "next/server";
import { lerResolucao } from "@/lib/loja";
import { AcessoNegado } from "@/lib/contexto";
import { ErroDeNegocio } from "@/lib/loja/erros";
import { anexarFoto } from "@/lib/loja/execucoes";
import { anexarProva } from "@/lib/loja/acoes";
import { armazenamento } from "@/lib/storage";
import { ImagemInvalida, TAMANHO_MAXIMO_FOTO } from "@/lib/storage/imagem";
import { registrarErro } from "@/lib/log";

export const dynamic = "force-dynamic";

// Upload de foto (item de checklist ou prova de plano de ação). Sessão e vínculo vêm do servidor; o corpo só diz
// o destino. Devolve uma URL assinada de curta duração para a pessoa ver o que enviou.
export async function POST(req: NextRequest) {
  const r = await lerResolucao();
  if (!r || r.resolucao.tipo !== "ok") return NextResponse.json({ erro: "Entre de novo para enviar a foto." }, { status: 401 });
  const ctx = r.resolucao.ctx;
  const tamanho = Number(req.headers.get("content-length") ?? 0);
  if (tamanho > TAMANHO_MAXIMO_FOTO + 64 * 1024) return NextResponse.json({ erro: "A foto é grande demais. O máximo é 8 MB." }, { status: 413 });
  try {
    const form = await req.formData();
    const arquivo = form.get("arquivo");
    if (!(arquivo instanceof File)) return NextResponse.json({ erro: "Escolha uma foto." }, { status: 400 });
    const bytes = Buffer.from(await arquivo.arrayBuffer());
    const alvo = String(form.get("alvo") ?? "item");
    const feito =
      alvo === "acao"
        ? await anexarProva(ctx, String(form.get("acaoId") ?? ""), bytes)
        : await anexarFoto(ctx, String(form.get("execucaoId") ?? ""), String(form.get("itemId") ?? ""), bytes);
    return NextResponse.json({ id: feito.id, url: await armazenamento().urlAssinada(ctx.tenantId, feito.chave, 300) });
  } catch (e) {
    if (e instanceof ImagemInvalida || e instanceof ErroDeNegocio) return NextResponse.json({ erro: e.message }, { status: 422 });
    if (e instanceof AcessoNegado) return NextResponse.json({ erro: "Você não tem permissão para isto." }, { status: 403 });
    registrarErro("[app] upload falhou:", e);
    return NextResponse.json({ erro: "Não foi possível enviar a foto. Tente de novo." }, { status: 500 });
  }
}
