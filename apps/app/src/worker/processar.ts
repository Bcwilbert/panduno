import { randomUUID } from "node:crypto";
import * as C from "./centro";
import { EXECUTORES, PASSOS, type Passo } from "./passos";
import { descreverErro } from "@/lib/log";

export const MAX_TENTATIVAS = 6;
export const idDoWorker = `worker-${randomUUID().slice(0, 8)}`;

// Ganchos para teste: simulam uma queda antes de um passo ou depois do efeito e antes de ele ser anotado.
export type Ganchos = {
  antesDoPasso?: (passo: Passo) => void | Promise<void>;
  depoisDoEfeito?: (passo: Passo) => void | Promise<void>;
};

export type Resultado = { jobId: string; tenantId: string; ok: boolean; erro?: string };

const atraso = (tentativas: number) => Math.min(5 * 2 ** (tentativas - 1), 300);

// Processa um trabalho já reservado, retomando do último passo confirmado (DONE).
export async function processarJob(job: C.JobReservado, ganchos: Ganchos = {}): Promise<Resultado> {
  await C.voltarParaPreparando(job.tenantId);
  const estado = await C.garantirPassos(job.id, [...PASSOS]);
  for (const { passo, status } of estado) {
    if (status === "DONE") continue;
    const nome = passo as Passo;
    try {
      await C.renovarReserva(job.id);
      await C.iniciarPasso(job.id, nome);
      await ganchos.antesDoPasso?.(nome);
      await EXECUTORES[nome](job.tenantId);
      await ganchos.depoisDoEfeito?.(nome);
      await C.concluirPasso(job.id, nome);
    } catch (e) {
      // Vai para o banco e para o log do worker: só a descrição limpa do erro.
      const msg = descreverErro(e);
      await C.falharPasso(job.id, nome, msg);
      if (job.tentativas >= MAX_TENTATIVAS) await C.falharJobDeVez(job.id, job.tenantId, `${nome}: ${msg}`);
      else await C.agendarNovaTentativa(job.id, `${nome}: ${msg}`, atraso(job.tentativas));
      return { jobId: job.id, tenantId: job.tenantId, ok: false, erro: `${nome}: ${msg}` };
    }
  }
  await C.concluirJob(job.id);
  return { jobId: job.id, tenantId: job.tenantId, ok: true };
}

// Reserva e processa um trabalho. Devolve null se a fila estiver vazia.
// `apenasLoja` existe para testes: processa só o trabalho daquela loja.
export async function processarProximo(ganchos: Ganchos = {}, workerId = idDoWorker, apenasLoja?: string): Promise<Resultado | null> {
  const job = await C.reservarJob(workerId, 300, apenasLoja);
  return job ? processarJob(job, ganchos) : null;
}
