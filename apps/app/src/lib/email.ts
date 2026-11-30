import nodemailer from "nodemailer";
import { registrarErro } from "@/lib/log";

export type ResultadoEmail = "enviado" | "falhou" | "nao_configurado";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export type CorpoConvite = { nome: string; loja: string; link: string; titular: boolean };

export function montarConvite(c: CorpoConvite) {
  const abertura = c.titular
    ? `Sua loja ${c.loja} já está pronta no Panduno. Crie sua senha neste link (vale por 7 dias):`
    : `Você foi convidado para ${c.loja} no Panduno. Crie sua senha neste link (vale por 7 dias):`;
  return {
    texto: `Olá, ${c.nome}!\n\n${abertura}\n\n${c.link}\n`,
    html: `<p>Olá, ${esc(c.nome)}!</p><p>${esc(abertura)}</p><p><a href="${esc(c.link)}">${esc(c.link)}</a></p>`,
  };
}

export function montarRedefinicao(c: { nome: string; link: string }) {
  const abertura = "Recebemos um pedido para criar uma nova senha no Panduno. O link vale por 1 hora:";
  const rodape = "Se não foi você, pode ignorar este e-mail: a sua senha continua a mesma.";
  return {
    texto: `Olá, ${c.nome}!\n\n${abertura}\n\n${c.link}\n\n${rodape}\n`,
    html: `<p>Olá, ${esc(c.nome)}!</p><p>${esc(abertura)}</p><p><a href="${esc(c.link)}">${esc(c.link)}</a></p><p>${esc(rodape)}</p>`,
  };
}

// Só envia se as variáveis SMTP_* estiverem definidas; quem chama decide o que fazer com "nao_configurado".
export async function enviarEmail(input: { para: string; assunto: string; texto: string; html: string }): Promise<ResultadoEmail> {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS || !SMTP_FROM) return "nao_configurado";
  try {
    const porta = Number(SMTP_PORT);
    const transporte = nodemailer.createTransport({ host: SMTP_HOST, port: porta, secure: porta === 465, auth: { user: SMTP_USER, pass: SMTP_PASS } });
    await transporte.sendMail({ from: SMTP_FROM, to: input.para, subject: input.assunto, text: input.texto, html: input.html });
    return "enviado";
  } catch (e) {
    registrarErro("[email] falha ao enviar:", e);
    return "falhou";
  }
}
