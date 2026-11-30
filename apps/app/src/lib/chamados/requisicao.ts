// Apoio das rotas de chamado: confere a origem do POST e lê os prints do formulário multipart.
import { NextResponse, type NextRequest } from "next/server";
import { AcessoNegado } from "@/lib/contexto";
import { ErroDeNegocio } from "@/lib/loja/erros";
import { ImagemInvalida } from "@/lib/storage/imagem";
import { MAX_ANEXOS, MAX_BYTES_ANEXO, prepararAnexos, type AnexoPronto } from "./anexos";
import { registrarErro } from "@/lib/log";

// Folga para os campos de texto e as bordas do multipart.
export const MAX_CORPO = MAX_ANEXOS * MAX_BYTES_ANEXO + 256 * 1024;

// O cookie de sessão já é SameSite=Lax; isto é a segunda trava: POST vindo de outro site é recusado.
export function origemValida(req: NextRequest): boolean {
  const origem = req.headers.get("origin");
  if (!origem) return true;
  try {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    return new URL(origem).host === host;
  } catch {
    return false;
  }
}

export function corpoGrandeDemais(req: NextRequest): boolean {
  return Number(req.headers.get("content-length") ?? 0) > MAX_CORPO;
}

export async function lerForm(req: NextRequest): Promise<{ form: FormData; anexos: AnexoPronto[] }> {
  const form = await req.formData();
  const arquivos = form.getAll("imagens").filter((f): f is File => f instanceof File && f.size > 0);
  const buffers = await Promise.all(arquivos.map(async (f) => Buffer.from(await f.arrayBuffer())));
  return { form, anexos: prepararAnexos(buffers) };
}

export function respostaDeErro(e: unknown): NextResponse {
  if (e instanceof ImagemInvalida || e instanceof ErroDeNegocio) return NextResponse.json({ erro: e.message }, { status: 422 });
  if (e instanceof AcessoNegado) return NextResponse.json({ erro: "Você não tem permissão para isto." }, { status: 403 });
  registrarErro("[app] chamado:", e);
  return NextResponse.json({ erro: "Não foi possível enviar agora. Tente de novo em instantes." }, { status: 500 });
}
