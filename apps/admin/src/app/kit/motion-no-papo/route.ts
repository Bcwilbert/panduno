import type { NextRequest } from "next/server";
import { abrirPagina } from "@/lib/kit-resposta";

export const dynamic = "force-dynamic";

export const GET = (req: NextRequest) => abrirPagina(req, "motion-pagina");
