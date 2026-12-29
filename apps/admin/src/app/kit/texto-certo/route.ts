import type { NextRequest } from "next/server";
import { abrirItem } from "@/lib/kit-resposta";

export const dynamic = "force-dynamic";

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

// Página de comandos do Kit Texto Certo. O endereço traz a compra e pode ficar nos favoritos.
export const GET = (req: NextRequest) =>
  abrirItem(req, "texto-pagina", undefined, () => ({ "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": TRAVA_DE_REDE }));
