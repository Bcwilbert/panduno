import nodemailer from "nodemailer";
import { registrarErro } from "@/lib/log";

export type ResultadoEmail = "enviado" | "falhou" | "nao_configurado";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// Só envia se as variáveis SMTP_* estiverem definidas; nunca derruba a ação que chamou.
async function enviar(oque: string, mensagem: { to: string; subject: string; text: string; html: string }): Promise<ResultadoEmail> {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS || !SMTP_FROM) return "nao_configurado";
  try {
    const porta = Number(SMTP_PORT);
    const transporte = nodemailer.createTransport({
      host: SMTP_HOST,
      port: porta,
      secure: porta === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
      // O padrão é esperar minutos; o webhook da Stripe não pode ficar preso num servidor de e-mail mudo.
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 8000,
    });
    await transporte.sendMail({ from: SMTP_FROM, ...mensagem });
    return "enviado";
  } catch (e) {
    registrarErro(`[email] falha ao enviar ${oque}:`, e);
    return "falhou";
  }
}

export function enviarConvite(input: { para: string; nome: string; link: string }): Promise<ResultadoEmail> {
  return enviar("convite", {
    to: input.para,
    subject: "Você foi convidado para a Central Panduno",
    text: `Olá, ${input.nome}!\n\nVocê foi convidado para entrar na Central Panduno. Crie sua senha neste link (vale por 7 dias):\n\n${input.link}\n`,
    html: `<p>Olá, ${esc(input.nome)}!</p><p>Você foi convidado para entrar na Central Panduno. Crie sua senha neste link (vale por 7 dias):</p><p><a href="${esc(input.link)}">${esc(input.link)}</a></p>`,
  });
}

// O iPhone abre a planilha baixada só para leitura. Vai na página /kit e no e-mail.
export const DICA_PLANILHA_CELULAR =
  "Vai preencher no celular? No iPhone, abra a planilha, toque em Compartilhar e escolha Planilhas Google, Excel ou Numbers. No Android, abra com o Planilhas Google. Se o aplicativo não aparecer, instale antes; os três são grátis. No computador é mais confortável.";

export function enviarLinkKit(input: { para: string; link: string }): Promise<ResultadoEmail> {
  return enviar("link do kit", {
    to: input.para,
    subject: "Seu Kit Preço Certo está pronto para baixar",
    text: `Pagamento confirmado. Obrigado pela compra!\n\nBaixe a planilha e o guia nesta página:\n\n${input.link}\n\n${DICA_PLANILHA_CELULAR}\n\nGuarde este e-mail: o link é só seu e serve para baixar de novo quando precisar.\n\nPrecisa de ajuda? Escreva para contato@panduno.com.br.\n`,
    html: `<p>Pagamento confirmado. Obrigado pela compra!</p><p>Baixe a planilha e o guia nesta página:</p><p><a href="${esc(input.link)}">Baixar o Kit Preço Certo</a></p><p>Se o link não abrir, copie este endereço:<br>${esc(input.link)}</p><p>${esc(DICA_PLANILHA_CELULAR)}</p><p>Guarde este e-mail: o link é só seu e serve para baixar de novo quando precisar.</p><p>Precisa de ajuda? Escreva para contato@panduno.com.br.</p>`,
  });
}
