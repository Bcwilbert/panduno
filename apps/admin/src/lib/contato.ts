// Regras do contato pelo WhatsApp na página de leads. Sem banco: serve à página, às ações e ao navegador.
import type { LeadStatus } from "@/generated/prisma/enums";

export const INTERESSE_CHECKLIST = "Checklist grátis";
export const META_CHAMADOS_DIA = 20;
// A nota é a única marca de quem pediu para parar: enquanto ela existir em um cadastro, o número fica sem botão.
export const NOTA_PAROU = "Pediu para não receber mensagens";

export type Situacao = "por-chamar" | "chamado" | "parou";

export const pediuParaParar = (notas: string | null) => !!notas?.includes(NOTA_PAROU);

// No começo, para o limite de tamanho das notas nunca cortar a marca.
export function anotarParada(notas: string | null) {
  if (pediuParaParar(notas)) return notas!;
  return notas ? `${NOTA_PAROU}\n${notas}` : NOTA_PAROU;
}

// Recebe todos os cadastros do mesmo número: a pessoa é uma só, mesmo que tenha se cadastrado várias vezes.
export function situacaoDoNumero(cadastros: { status: LeadStatus; notas: string | null }[]): Situacao {
  if (cadastros.some((c) => pediuParaParar(c.notas))) return "parou";
  return cadastros.some((c) => c.status !== "NOVO") ? "chamado" : "por-chamar";
}

// O nome vem de um formulário aberto: só passa uma palavra feita de letras, para ninguém pôr link ou recado na mensagem.
export function primeiroNome(nome: string) {
  // Tira emoji e pontuação das pontas; marca de código ou de endereço fica, e a palavra é recusada logo abaixo.
  const palavra = nome
    .normalize("NFC")
    .split(/[\s&]+/)
    .map((p) => p.replace(/^[^\p{L}\p{N}<>@/=]+|[^\p{L}\p{N}<>@/=]+$/gu, ""))
    .find(Boolean);
  if (!palavra || palavra.length > 30 || !/^\p{Script=Latin}[\p{Script=Latin}'’-]+$/u.test(palavra)) return null;
  return palavra[0].toLocaleUpperCase("pt-BR") + palavra.slice(1).toLocaleLowerCase("pt-BR");
}

// Texto aprovado palavra por palavra.
export function mensagemChecklist(nome: string) {
  const primeiro = primeiroNome(nome);
  return [
    `Oi${primeiro ? `, ${primeiro}` : ""}! Aqui é da Panduno. Você pegou o nosso checklist de abertura e fechamento da cozinha. Conseguiu abrir o PDF?`,
    "Uma dica: comece só pela folha de fechamento, por uma semana. Ela já inclui o que deixar pronto para o dia seguinte.",
    "E me conta: o que mais aperta aí hoje, o preço dos pratos, as folgas da equipe ou as promoções? Se preferir não receber mensagens, é só avisar.",
  ].join("\n\n");
}

export const ehCelular = (userAgent: string | null) => /Mobi|Android|iPhone|iPad/i.test(userAgent ?? "");

// No computador, o wa.me pode abrir o aplicativo pessoal; o WhatsApp Web abre a conta da Panduno.
export function enderecoWhatsapp({ whatsapp, celular, texto }: { whatsapp: string; celular: boolean; texto?: string }) {
  const numero = `55${whatsapp.replace(/\D/g, "")}`;
  const t = texto ? encodeURIComponent(texto) : "";
  if (celular) return `https://wa.me/${numero}${t && `?text=${t}`}`;
  return `https://web.whatsapp.com/send?phone=${numero}${t && `&text=${t}`}`;
}
