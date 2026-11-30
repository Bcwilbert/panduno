import nodemailer from "nodemailer";
import { registrarErro } from "@/lib/log";

export type ResultadoEmail = "enviado" | "falhou" | "nao_configurado";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// Só envia se as variáveis SMTP_* estiverem definidas; nunca derruba a ação que chamou.
export async function enviarConvite(input: { para: string; nome: string; link: string }): Promise<ResultadoEmail> {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS || !SMTP_FROM) return "nao_configurado";
  try {
    const porta = Number(SMTP_PORT);
    const transporte = nodemailer.createTransport({
      host: SMTP_HOST,
      port: porta,
      secure: porta === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
    await transporte.sendMail({
      from: SMTP_FROM,
      to: input.para,
      subject: "Você foi convidado para a Central Panduno",
      text: `Olá, ${input.nome}!\n\nVocê foi convidado para entrar na Central Panduno. Crie sua senha neste link (vale por 7 dias):\n\n${input.link}\n`,
      html: `<p>Olá, ${esc(input.nome)}!</p><p>Você foi convidado para entrar na Central Panduno. Crie sua senha neste link (vale por 7 dias):</p><p><a href="${esc(input.link)}">${esc(input.link)}</a></p>`,
    });
    return "enviado";
  } catch (e) {
    registrarErro("[email] falha ao enviar convite:", e);
    return "falhou";
  }
}
