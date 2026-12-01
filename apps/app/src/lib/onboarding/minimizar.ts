// Minimização do que o titular escreve (onboarding-ia, critério D4): antes de gravar ou de enviar ao fornecedor de IA,
// dados pessoais dispensáveis viram um marcador. Para conhecer a operação da loja, o Panduno não precisa deles.
// Nomes de pessoas: não dá para reconhecer qualquer nome com segurança, então são trocados os nomes de quem tem vínculo
// com a loja (lista que o servidor monta a partir da identidade). O texto continua sendo só texto (B7).

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "");
const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function luhnOk(digitos: string): boolean {
  let soma = 0;
  for (let i = 0; i < digitos.length; i++) {
    let d = Number(digitos[digitos.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    soma += d;
  }
  return soma % 10 === 0;
}

const REGRAS: [RegExp, string | ((trecho: string) => string)][] = [
  // e-mail
  // Quantificadores limitados (64 e 63, os máximos do formato): sem limite, texto longo sem @ custava tempo quadrático.
  [/[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})*\.[A-Za-z]{2,}/g, "[e-mail]"],
  // senha dita no texto
  [/\b(senha|password|pin)(\s*(?:é|e|:|=)\s*)\S+/gi, "$1$2[oculto]"],
  // CNPJ (com ou sem pontuação) antes do CPF, para não ser cortado ao meio
  [/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, "[CNPJ]"],
  // cartão: 13 a 19 dígitos com espaços ou hífens, conferido pelo dígito de Luhn
  [/\b(?:\d[ -]?){12,18}\d\b/g, (t) => (luhnOk(t.replace(/\D/g, "")) ? "[cartão]" : t)],
  // CPF
  [/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[CPF]"],
  // telefone brasileiro: (11) 99999-9999, 11 99999 9999, +55 11 999999999, 9999-9999
  [/(?:\+?55\s?)?(?:\(?\b\d{2}\)?\s?)?\b9?\d{4}[-\s]?\d{4}\b/g, (t) => (t.replace(/\D/g, "").length >= 8 ? "[telefone]" : t)],
  // matrícula, crachá ou registro de funcionário com número
  [/\b(matr[íi]cula|crach[áa]|registro|re)(\s*(?:n[º°o.]?\s*|:\s*|é\s*)?)\d[\d.-]*/gi, "$1$2[número]"],
];

export function minimizarTexto(texto: string, nomesDaEquipe: readonly string[] = []): string {
  // NFC: com acento decomposto (NFD, comum ao colar do Mac), os índices dos nomes da equipe deixavam de bater.
  let t = texto.normalize("NFC");
  for (const [r, troca] of REGRAS) t = typeof troca === "string" ? t.replace(r, troca) : t.replace(r, troca);
  // Nomes de quem tem vínculo com a loja: o nome completo e o primeiro nome (com 3 letras ou mais), sem diferenciar acento.
  const nomes = new Set<string>();
  for (const n of nomesDaEquipe) {
    const limpo = n.trim();
    if (limpo.length >= 3) nomes.add(limpo);
    const primeiro = limpo.split(/\s+/)[0];
    if (primeiro && primeiro.length >= 3) nomes.add(primeiro);
  }
  const ordenados = [...nomes].sort((a, b) => b.length - a.length);
  for (const n of ordenados) {
    const alvo = semAcento(n);
    // Compara sem acento, mas troca no texto original, letra por letra (a normalização não muda o tamanho).
    const base = semAcento(t);
    const r = new RegExp(`(?<![\\p{L}\\p{N}])${escapar(alvo)}(?![\\p{L}\\p{N}])`, "giu");
    let saida = "";
    let ultimo = 0;
    for (const m of base.matchAll(r)) {
      saida += t.slice(ultimo, m.index) + "[pessoa da equipe]";
      ultimo = m.index! + m[0].length;
    }
    t = saida + t.slice(ultimo);
  }
  return t;
}
