import { casasDe, compararDecimais, normalizarDecimal } from "./decimal";
import { vereditoDeFotos } from "./fotos";
import { obrigatorio, type FotoDoItem, type RegraItem, type Resposta, type Veredito } from "./tipos";

export type Avaliacao = {
  veredito: Veredito;
  // Por que deu esse resultado, em termos que a tela sabe explicar.
  motivo: "SEM_RESPOSTA" | "FOTO_FALTANDO" | "ACIMA_DO_LIMITE" | "ABAIXO_DO_LIMITE" | "FORA_DA_REGRA" | "AGUARDA_REVISAO" | "FOTO" | "OK" | "INFORMATIVO";
};

export type EntradaBruta = { booleano?: boolean | null; texto?: string | null; escolha?: string | null; numero?: string | null; inteiro?: string | number | null };

export type Validacao = { ok: true; resposta: Resposta } | { ok: false; erro: string };

const vazio = (v: string | null | undefined) => v === null || v === undefined || v.trim() === "";

// Converte o que a pessoa digitou na resposta tipada, ou diz o que está errado em palavras de gente.
// Campo vazio é EM_BRANCO (ausência), nunca zero.
export function validarEntrada(regra: RegraItem, entrada: EntradaBruta): Validacao {
  switch (regra.tipo) {
    case "SIM_NAO":
      return entrada.booleano === null || entrada.booleano === undefined ? { ok: true, resposta: { estado: "EM_BRANCO" } } : { ok: true, resposta: { estado: "RESPONDIDA", booleano: entrada.booleano } };
    case "TEXTO":
      return vazio(entrada.texto) ? { ok: true, resposta: { estado: "EM_BRANCO" } } : { ok: true, resposta: { estado: "RESPONDIDA", texto: entrada.texto!.trim() } };
    case "ESCOLHA": {
      if (vazio(entrada.escolha)) return { ok: true, resposta: { estado: "EM_BRANCO" } };
      if (!(regra.opcoes ?? []).includes(entrada.escolha!)) return { ok: false, erro: "Escolha uma das opções da lista." };
      return { ok: true, resposta: { estado: "RESPONDIDA", escolha: entrada.escolha } };
    }
    case "NUMERO": {
      if (vazio(entrada.numero)) return { ok: true, resposta: { estado: "EM_BRANCO" } };
      const n = normalizarDecimal(entrada.numero!);
      if (n === null) return { ok: false, erro: "Digite só o número. Pode usar vírgula, como 9,5." };
      if (casasDe(n) > (regra.casas ?? 0)) {
        const c = regra.casas ?? 0;
        return { ok: false, erro: c === 0 ? "Use um número sem casas depois da vírgula." : `Use no máximo ${c} ${c === 1 ? "casa" : "casas"} depois da vírgula.` };
      }
      return { ok: true, resposta: { estado: "RESPONDIDA", numero: n } };
    }
    case "CONTAGEM": {
      const bruto = entrada.inteiro === null || entrada.inteiro === undefined ? "" : String(entrada.inteiro).trim();
      if (bruto === "") return { ok: true, resposta: { estado: "EM_BRANCO" } };
      if (!/^\d+$/.test(bruto) || bruto.length > 9) return { ok: false, erro: "Digite um número inteiro, sem vírgula. Zero vale." };
      return { ok: true, resposta: { estado: "RESPONDIDA", inteiro: Number(bruto) } };
    }
    case "FOTO":
      return { ok: true, resposta: { estado: "RESPONDIDA" } };
  }
}

const temLimites = (r: RegraItem) => !vazio(r.minimo) || !vazio(r.maximo);

function foraDoIntervalo(valor: string, r: RegraItem): "ACIMA_DO_LIMITE" | "ABAIXO_DO_LIMITE" | null {
  if (!vazio(r.maximo) && compararDecimais(valor, r.maximo!) > 0) return "ACIMA_DO_LIMITE";
  if (!vazio(r.minimo) && compararDecimais(valor, r.minimo!) < 0) return "ABAIXO_DO_LIMITE";
  return null;
}

// Veredito só da resposta (sem foto). Item sem regra objetiva: obrigatório vai à revisão humana; opcional é informativo.
function vereditoDaResposta(r: RegraItem, resp: Resposta | null): Avaliacao | "SEM_RESPOSTA" {
  if (r.tipo === "FOTO") return { veredito: "PASSED", motivo: "OK" };
  if (!resp || resp.estado === "EM_BRANCO") return "SEM_RESPOSTA";
  const semRegra: Avaliacao = obrigatorio(r.exigencia) ? { veredito: "INCONCLUSIVE", motivo: "AGUARDA_REVISAO" } : { veredito: "PASSED", motivo: "INFORMATIVO" };
  switch (r.tipo) {
    case "SIM_NAO": {
      const esperada = r.esperada ?? true;
      return resp.booleano === esperada ? { veredito: "PASSED", motivo: "OK" } : { veredito: "FAILED", motivo: "FORA_DA_REGRA" };
    }
    case "ESCOLHA":
      return (r.opcoesAceitas ?? []).includes(resp.escolha ?? "") ? { veredito: "PASSED", motivo: "OK" } : { veredito: "FAILED", motivo: "FORA_DA_REGRA" };
    case "TEXTO":
      return r.revisaoHumana ? { veredito: "INCONCLUSIVE", motivo: "AGUARDA_REVISAO" } : { veredito: "PASSED", motivo: "OK" };
    case "NUMERO": {
      if (!temLimites(r)) return semRegra;
      const fora = foraDoIntervalo(resp.numero ?? "0", r);
      return fora ? { veredito: "FAILED", motivo: fora } : { veredito: "PASSED", motivo: "OK" };
    }
    case "CONTAGEM": {
      if (!temLimites(r)) return semRegra;
      const fora = foraDoIntervalo(String(resp.inteiro ?? 0), r);
      return fora ? { veredito: "FAILED", motivo: fora } : { veredito: "PASSED", motivo: "OK" };
    }
  }
}

// Veredito do item = resposta + fotos. Uma falha objetiva manda (a foto não "desfaz" a temperatura fora do limite);
// sem falha, foto faltando ou sem decisão deixa o item inconclusivo; só com tudo aprovado ele passa.
export function avaliarItem(regra: RegraItem, resposta: Resposta | null, fotos: FotoDoItem[] = []): Avaliacao {
  const minimo = regra.fotoMin ?? 0;
  const exigeFoto = minimo > 0 || regra.tipo === "FOTO";
  const base = vereditoDaResposta(regra, resposta);
  if (base === "SEM_RESPOSTA") return { veredito: "MISSING", motivo: "SEM_RESPOSTA" };
  if (!exigeFoto && fotos.length === 0) return base;
  if (regra.tipo === "FOTO" && fotos.length === 0) return { veredito: "MISSING", motivo: "SEM_RESPOSTA" };
  if (exigeFoto && fotos.length === 0) return { veredito: "MISSING", motivo: "FOTO_FALTANDO" };
  const vFoto = vereditoDeFotos(fotos, Math.max(minimo, regra.tipo === "FOTO" ? 1 : 0));
  if (base.veredito === "FAILED") return base;
  if (vFoto === "FAILED") return { veredito: "FAILED", motivo: "FOTO" };
  if (vFoto === "INCONCLUSIVE") return { veredito: "INCONCLUSIVE", motivo: fotos.length < minimo ? "FOTO_FALTANDO" : "FOTO" };
  return base;
}

// Falta alguma coisa para a pessoa poder enviar? (item obrigatório sem resposta ou com foto abaixo do mínimo)
export function pendenciaDeEnvio(regra: RegraItem, resposta: Resposta | null, qtdFotos: number): string | null {
  if (!obrigatorio(regra.exigencia)) return null;
  const respondido = regra.tipo === "FOTO" || (!!resposta && resposta.estado === "RESPONDIDA");
  if (!respondido) return "Falta responder.";
  const minimo = Math.max(regra.fotoMin ?? 0, regra.tipo === "FOTO" ? 1 : 0);
  if (qtdFotos < minimo) return minimo === 1 ? "Falta a foto." : `Faltam fotos: ${qtdFotos} de ${minimo}.`;
  return null;
}
