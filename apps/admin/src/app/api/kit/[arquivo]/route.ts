import type { NextRequest } from "next/server";
import { abrirItem } from "@/lib/kit-resposta";

export const dynamic = "force-dynamic";

const MIMES: Record<string, string> = {
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
};

// Download: confere a compra de novo, porque este endereço pode ser aberto sem passar pela página.
export async function GET(req: NextRequest, { params }: { params: Promise<{ arquivo: string }> }) {
  const { arquivo } = await params;
  return abrirItem(req, arquivo, req.nextUrl.searchParams.get("nome") ?? undefined, ({ baixarComo }) => ({
    "Content-Type": MIMES[baixarComo.slice(baixarComo.lastIndexOf(".")).toLowerCase()],
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(baixarComo).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
  }));
}
