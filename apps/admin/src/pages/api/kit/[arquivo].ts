import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import type { NextApiRequest, NextApiResponse } from "next";
import { NextRequest } from "next/server";
import { baixarItem } from "@/lib/kit-resposta";
import { registrarErro } from "@/lib/log";

// Única rota fora de src/app: lá o Next descarta o Content-Length (next/dist/server/send-response.js), e sem ele o
// navegador não mostra quanto falta de um arquivo de dezenas de MB.
export const config = { api: { bodyParser: false, responseLimit: false } };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET" && req.method !== "HEAD") return void res.writeHead(405, { Allow: "GET, HEAD" }).end();
  const headers = new Headers(Object.entries(req.headers).map(([nome, valor]): [string, string] => [nome, String(valor)]));
  const r = await baixarItem(new NextRequest(new URL(req.url!, "http://localhost"), { method: req.method, headers }), String(req.query.arquivo));
  res.writeHead(r.status, Object.fromEntries(r.headers));
  if (!r.body) return void res.end();
  try {
    await pipeline(Readable.fromWeb(r.body as unknown as ReadableStream), res);
  } catch (e) {
    // Quem desiste do download no meio não é erro.
    if ((e as NodeJS.ErrnoException).code !== "ERR_STREAM_PREMATURE_CLOSE") registrarErro("[kit] download interrompido:", e);
  }
}
