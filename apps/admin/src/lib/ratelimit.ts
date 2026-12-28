// Limite simples em memória, por processo: 5 envios a cada 10 minutos por IP (ou o máximo pedido por quem chama).
// Com mais de uma réplica o limite vale por réplica; basta pra segurar spam de formulário.
const JANELA_MS = 10 * 60 * 1000;
const MAXIMO = 5;
const hits = new Map<string, number[]>();

export function limitar(chave: string, agora = Date.now(), maximo = MAXIMO): boolean {
  const recentes = (hits.get(chave) ?? []).filter((t) => agora - t < JANELA_MS);
  if (recentes.length >= maximo) {
    hits.set(chave, recentes);
    return false;
  }
  recentes.push(agora);
  hits.set(chave, recentes);
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (v.every((t) => agora - t >= JANELA_MS)) hits.delete(k);
  }
  return true;
}
