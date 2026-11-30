// Worker do produto: consome os ProvisioningJob do Center e esvazia a outbox de e-mails.
// Uso: npm run worker   (precisa de CENTER_DATABASE_URL, ADMIN_DATABASE_URL, IDENTITY_DATABASE_URL e das chaves)
import "dotenv/config";
import { avisoDoSimulado } from "../src/lib/ia/aviso-simulado";
import { enviarPendentes } from "../src/worker/emails";
import { atualizarLojasDefasadas } from "../src/worker/atualizar-lojas";
import { materializarTodasAsLojas } from "../src/worker/turnos";
import { sincronizarSuporte } from "../src/worker/suporte";
import { sincronizarIa } from "../src/worker/ia";
import { levarConsumoAoCenter } from "../src/worker/consumo-ia";
import { idDoWorker, processarProximo } from "../src/worker/processar";
import { encerrarCentro } from "../src/worker/centro";
import { prisma } from "../src/lib/db";
import { registrarErro } from "../src/lib/log";

const INTERVALO_MS = Number(process.env.WORKER_INTERVALO_MS ?? 3000);
const INTERVALO_SUPORTE_MS = Number(process.env.SUPORTE_INTERVALO_MS ?? 15000);
// Cópia da configuração de IA do Center (só banco; a chave segue cifrada). Mudou no Center, vale na próxima rodada.
const INTERVALO_IA_MS = Number(process.env.IA_INTERVALO_MS ?? 30000);
let ultimoSuporte = 0;
let ultimaIa = 0;
let parar = false;
for (const sinal of ["SIGINT", "SIGTERM"] as const) process.on(sinal, () => (parar = true));

const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log(`[worker] ${idDoWorker} no ar`);
  const avisoSimulado = avisoDoSimulado();
  if (avisoSimulado) console.warn(avisoSimulado);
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
      if (Date.now() - ultimaIa >= INTERVALO_IA_MS) {
        ultimaIa = Date.now();
        try {
          const ia = await sincronizarIa();
          if (ia.copiou) console.log(`[worker] ia: configuração ${ia.configurado ? "copiada do Center" : "removida (o Center não tem configuração)"}; ${ia.lojasHabilitadas} loja(s) habilitada(s)`);
          const consumo = await levarConsumoAoCenter();
          if (consumo.dias || consumo.reservasLiberadas || consumo.recusas) console.log(`[worker] ia: consumo de ${consumo.dias} dia(s) de loja levado ao Center; ${consumo.reservasLiberadas} reserva(s) presa(s) fechada(s) pela estimativa; ${consumo.recusas} recusa(s) por teto levada(s)`);
        } catch (e) {
          // Só o código do erro (42501 = sem permissão: rode de novo o init-producao.sql; 42P01 = tabela ausente; ECONNREFUSED...):
          // a mensagem do banco pode citar valores da linha.
          const codigo = e && typeof e === "object" && "code" in e && typeof (e as { code: unknown }).code === "string" ? (e as { code: string }).code.slice(0, 20) : "desconhecido";
          console.error(`[worker] ia: não consegui sincronizar a configuração ou o consumo com o Center (código ${codigo}); tento de novo na próxima rodada.`);
        }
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
