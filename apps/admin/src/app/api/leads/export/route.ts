import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getSessao } from "@/lib/sessao";
import { podeVer } from "@/lib/permissoes";
import { filtroLeads } from "@/lib/leads";

export const dynamic = "force-dynamic";

// Evita que o Excel interprete o campo como fórmula (CSV injection) e escapa aspas.
function celula(v: string | null | undefined) {
  let s = v ?? "";
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export async function GET(req: NextRequest) {
  const sessao = await getSessao();
  if (!sessao) return NextResponse.json({ ok: false }, { status: 401 });
  if (!podeVer(sessao.role, "leads")) return NextResponse.json({ ok: false }, { status: 403 });
  const p = req.nextUrl.searchParams;
  const leads = await prisma.lead.findMany({
    where: filtroLeads(p.get("q") ?? "", p.get("status") ?? ""),
    orderBy: { createdAt: "desc" },
  });
  const linhas = [
    ["Recebido em", "Nome", "WhatsApp", "Restaurante", "Interesse", "Origem", "Status", "Demonstração em", "Notas", "utm_source", "utm_medium", "utm_campaign", "utm_content"].map(celula).join(";"),
    ...leads.map((l) =>
      [l.createdAt.toISOString(), l.nome, l.whatsapp, l.restaurante, l.interesse, l.origem, l.status, l.demoEm?.toISOString(), l.notas, l.utmSource, l.utmMedium, l.utmCampaign, l.utmContent]
        .map(celula)
        .join(";"),
    ),
  ];
  // BOM + separador ";" para abrir certo no Excel em português.
  const corpo = "﻿" + linhas.join("\r\n") + "\r\n";
  const data = new Date().toISOString().slice(0, 10);
  return new NextResponse(corpo, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${data}.csv"`,
    },
  });
}
