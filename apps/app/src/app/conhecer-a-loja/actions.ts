"use server";

import { redirect } from "next/navigation";
import { exigirLoja } from "@/lib/loja";
import { AcessoNegado } from "@/lib/contexto";
import { adiar, enviarMensagem, estadoDaConversa, listarMensagens, marcarApresentada, registrarCiencia, type EstadoDaConversa, type MensagemTela, type ResultadoEnvio } from "@/lib/onboarding/conversa";

// A tela do aviso chegou ao navegador: a apresentação conta como vista (o Início não desvia mais). Sem efeito para
// quem não é o titular elegível.
export async function apresentacaoVista() {
  const ctx = await exigirLoja();
  await marcarApresentada(ctx).catch((e) => {
    if (!(e instanceof AcessoNegado)) throw e;
  });
}

// "Começar conversa" / "Continuar conversa": registra a ciência e abre a conversa.
export async function comecarConversa() {
  const ctx = await exigirLoja();
  try {
    await registrarCiencia(ctx);
  } catch (e) {
    if (e instanceof AcessoNegado) redirect("/");
    throw e;
  }
  redirect("/conhecer-a-loja");
}

// "Agora não": volta ao Início, sem nenhuma chamada de IA.
export async function agoraNao() {
  const ctx = await exigirLoja();
  try {
    await adiar(ctx);
  } catch (e) {
    if (!(e instanceof AcessoNegado)) throw e;
  }
  redirect("/");
}

export type RespostaEnvio = { resultado: ResultadoEnvio; mensagens: MensagemTela[]; estado: EstadoDaConversa };

// Um turno. Devolve a conversa inteira de novo: a tela mostra o que está gravado (fonte única), então duas abas ou
// uma rede que caiu nunca deixam a tela com uma mensagem a mais ou a menos.
export async function enviar(texto: string, chaveTurno: string): Promise<RespostaEnvio> {
  const ctx = await exigirLoja();
  try {
    const resultado = await enviarMensagem(ctx, String(texto ?? ""), String(chaveTurno ?? ""));
    return { resultado, mensagens: await listarMensagens(ctx), estado: await estadoDaConversa(ctx) };
  } catch (e) {
    if (e instanceof AcessoNegado) redirect("/");
    throw e;
  }
}
