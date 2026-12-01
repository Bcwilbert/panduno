// Worker do produto: consome os ProvisioningJob do Center e esvazia a outbox de e-mails.
// Uso: npm run worker   (precisa de CENTER_DATABASE_URL, ADMIN_DATABASE_URL, IDENTITY_DATABASE_URL e das chaves)
import "dotenv/config";
import { enviarPendentes } from "../src/worker/emails";
import { atualizarLojasDefasadas } from "../src/worker/atualizar-lojas";
import { materializarTodasAsLojas } from "../src/worker/turnos";
import { sincronizarSuporte } from "../src/worker/suporte";
import { idDoWorker, processarProximo } from "../src/worker/processar";
import { encerrarCentro } from "../src/worker/centro";
import { prisma } from "../src/lib/db";
import { registrarErro } from "../src/lib/log";

const INTERVALO_MS = Number(process.env.WORKER_INTERVALO_MS ?? 3000);
const INTERVALO_SUPORTE_MS = Number(process.env.SUPORTE_INTERVALO_MS ?? 15000);
let ultimoSuporte = 0;
let parar = false;
for (const sinal of ["SIGINT", "SIGTERM"] as const) process.on(sinal, () => (parar = true));

const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log(`[worker] ${idDoWorker} no ar`);
  while (!parar) {
    try {
      const r = await processarProximo();
      if (r) {
        console.log(`[worker] ${r.tenantId}: ${r.ok ? "loja pronta" : `falhou (${r.erro}); nova tentativa agendada`}`);
        continue;
      }
      await enviarPendentes();
      if (Date.now() - ultimoSuporte >= INTERVALO_SUPORTE_MS) {
        ultimoSuporte = Date.now();
        const s = await sincronizarSuporte();
        if (s.enviados || s.recebidas) console.log(`[worker] suporte: ${s.enviados} chamado(s) levado(s) ao Center (${s.mensagensEnviadas} mensagem(ns)), ${s.recebidas} resposta(s) da equipe trazida(s)`);
        for (const e of s.erros) console.error(`[worker] suporte: ${e}`);
      }
      for (const r of await atualizarLojasDefasadas()) console.log(`[worker] ${r.tenantId}: schema ${r.ok ? `na versão ${r.para}` : `não migrou (${r.erro})`}`);
      for (const r of await materializarTodasAsLojas()) if (r.criadas || r.abertas || r.atrasadas) console.log(`[worker] ${r.tenantId}: ${r.criadas} prevista(s), ${r.abertas} aberta(s), ${r.atrasadas} atrasada(s)`);
    } catch (e) {
      registrarErro("[worker] erro no ciclo:", e);
    }
    await dorme(INTERVALO_MS);
  }
  await encerrarCentro();
  await prisma.$disconnect();
}

void main();
