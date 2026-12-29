import nodemailer from "nodemailer";
import { registrarErro } from "@/lib/log";
import { nomesDe, tituloDe, type Produto } from "@/lib/produtos";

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

// Um e-mail por compra, com tudo o que foi pago nela.
export function enviarLinkKit(input: { para: string; link: string; produtos: Produto[] }): Promise<ResultadoEmail> {
  const { link, produtos } = input;
  const nomes = nomesDe(produtos);
  const instrucao = produtos.length === 1 ? produtos[0].noEmail : "Baixe tudo nesta página:";
  // O Kit Texto Certo não tem planilha.
  const dica = produtos.some((p) => p.env !== "TEXTO_STRIPE_PRODUCT_ID") ? DICA_PLANILHA_CELULAR : "";
  return enviar("link do kit", {
    to: input.para,
    subject: `${tituloDe(produtos)} para ${produtos.length === 1 && !dica ? "usar" : "baixar"}`,
    text: `Pagamento confirmado: ${nomes}. Obrigado pela compra!\n\n${instrucao}\n\n${link}\n\n${dica && `${dica}\n\n`}Guarde este e-mail: o link é só seu e serve para abrir de novo quando precisar.\n\nPrecisa de ajuda? Escreva para contato@panduno.com.br.\n`,
    html: `<p>Pagamento confirmado: ${esc(nomes)}. Obrigado pela compra!</p><p>${esc(instrucao)}</p><p><a href="${esc(link)}">Abrir a minha compra</a></p><p>Se o link não abrir, copie este endereço:<br>${esc(link)}</p>${dica && `<p>${esc(dica)}</p>`}<p>Guarde este e-mail: o link é só seu e serve para abrir de novo quando precisar.</p><p>Precisa de ajuda? Escreva para contato@panduno.com.br.</p>`,
  });
}
