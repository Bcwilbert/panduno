import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { registrarErro } from "@/lib/log";

// O que a central entrega depois do pagamento. Cada produto é ligado pela variável com o código dele na Stripe (prod_...);
// sem ela, fica desligado. Os arquivos ficam na pasta KIT_DIR do servidor, nunca no git nem na imagem, que são públicos.

export type Item = {
  // Endereço do download: /api/kit/<id>. A página de comandos não é download: abre em PAGINA_TEXTO.
  id: string;
  nome?: string; // só nas fichas: qual arquivo da pasta
  arquivo: string; // caminho dentro de KIT_DIR
  baixarComo: string;
  titulo: string;
  texto: string;
  botao: string;
};
export type ItemDaCompra = Item & { disponivel: boolean };

export type Produto = {
  chave: string; // nome fixo no resumo do Painel e em ProdutoDia: não muda depois de gravado
  env: string;
  nome: string;
  // "Seu Kit Preço Certo está pronto": o trecho em destaque é a marca.
  posse: string;
  marca: string;
  pronto: string;
  orientacao: string;
  noEmail: string;
  itens: Item[] | (() => Promise<Item[]>);
};

export const PAGINA_TEXTO = "/kit/texto-certo";

const PASTA_FICHAS = "fichas";
const semExtensao = (n: string) => n.slice(0, -path.extname(n).length);
export const ehPlanilha = (i: Item) => i.arquivo.toLowerCase().endsWith(".xlsx");
const caminho = (arquivo: string) => path.join(/* turbopackIgnore: true */ process.env.KIT_DIR || "/data/kit", arquivo);

// As fichas são uma planilha e quantos PDFs houver na pasta: o nome de cada arquivo é o título que o comprador lê.
async function itensDasFichas(): Promise<Item[]> {
  const nomes = await readdir(/* turbopackIgnore: true */ caminho(PASTA_FICHAS)).catch((e: NodeJS.ErrnoException) => {
    // Pasta que não existe já aparece no registro como arquivo faltando. Nenhum erro daqui derruba o resto da compra.
    if (e.code !== "ENOENT") registrarErro("[kit] a pasta das fichas não pôde ser lida:", e);
    return [] as string[];
  });
  const doTipo = (ext: string) =>
    nomes.filter((n) => !n.startsWith(".") && n.toLowerCase().endsWith(ext)).sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));
  const item = (nome: string, texto: string, botao: string): Item => ({
    id: "fichas", nome, arquivo: path.join(PASTA_FICHAS, nome), baixarComo: nome.normalize("NFC"), titulo: semExtensao(nome).normalize("NFC"), texto, botao,
  });
  const planilhas = doTipo(".xlsx");
  const pdfs = doTipo(".pdf");
  // Sem nenhum arquivo de um dos tipos, entra um nome padrão: ele não existe na pasta e aparece como indisponível.
  return [
    ...(planilhas.length ? planilhas : ["Planilha das fichas.xlsx"]).map((n) => item(n, "Abre no Excel e no Google Planilhas.", "Baixar a planilha")),
    ...(pdfs.length ? pdfs : ["Fichas em PDF.pdf"]).map((n) => item(n, "Em PDF, para abrir no celular ou imprimir.", "Baixar o PDF")),
  ];
}

export const PRODUTOS: Produto[] = [
  {
    chave: "kit-preco-certo",
    env: "KIT_STRIPE_PRODUCT_ID",
    nome: "Kit Preço Certo",
    posse: "Seu Kit",
    marca: "Preço Certo",
    pronto: "está pronto",
    orientacao: "Baixe os dois arquivos. Comece pelo guia: ele mostra como preencher a planilha, uma aba de cada vez.",
    noEmail: "Baixe a planilha e o guia nesta página:",
    itens: [
      { id: "planilha", arquivo: "planilha.xlsx", baixarComo: "Planilha Preço Certo.xlsx", titulo: "Planilha Preço Certo", texto: "Contas, ingredientes, pratos e resumo. Abre no Excel e no Google Planilhas.", botao: "Baixar a planilha" },
      { id: "guia", arquivo: "guia.pdf", baixarComo: "Guia Preço Certo.pdf", titulo: "Guia Preço Certo", texto: "O passo a passo em PDF, das contas do mês ao preço de cada prato.", botao: "Baixar o guia" },
    ],
  },
  {
    chave: "fichas-de-montagem",
    env: "FICHAS_STRIPE_PRODUCT_ID",
    nome: "Fichas de montagem",
    posse: "Suas",
    marca: "Fichas de montagem",
    pronto: "estão prontas",
    orientacao: "A Planilha Preço Certo com Fichas tem tudo da planilha do kit e mais a aba 5 Ficha. Escolha o prato na célula amarela e imprima em Arquivo, Imprimir. As Fichas de exemplo mostram como fica uma folha preenchida.",
    noEmail: "Baixe a planilha e as fichas de exemplo nesta página:",
    itens: itensDasFichas,
  },
  {
    chave: "kit-texto-certo",
    env: "TEXTO_STRIPE_PRODUCT_ID",
    nome: "Kit Texto Certo",
    posse: "Seu Kit",
    marca: "Texto Certo",
    pronto: "está pronto",
    orientacao: "Comece pela página dos comandos. Abra no navegador do celular e salve nos favoritos: o link continua valendo.",
    noEmail: "Abra os comandos e baixe o PDF nesta página:",
    itens: [
      { id: "texto-pagina", arquivo: "texto-certo.html", baixarComo: "", titulo: "Página dos comandos", texto: "Preencha os campos, copie o comando e cole na sua IA. O que você preenche fica guardado só no seu navegador.", botao: "Abrir os comandos" },
      { id: "texto-pdf", arquivo: "texto-certo.pdf", baixarComo: "Kit Texto Certo.pdf", titulo: "Kit Texto Certo em PDF", texto: "Os mesmos comandos, para guardar ou imprimir.", botao: "Baixar o PDF" },
    ],
  },
];

// Os produtos grátis, só para o resumo do Painel. `interesse` é o texto que o formulário do site grava em Lead.
export const GRATIS = [
  { chave: "checklist", nome: "Checklist da cozinha", interesse: "Checklist grátis" },
  { chave: "calculadora-do-prato", nome: "Calculadora do Prato", interesse: "Calculadora do Prato" },
  { chave: "resposta-certa", nome: "Resposta Certa", interesse: "Resposta Certa" },
];

// Os produtos ligados que estão entre os códigos pagos.
export const produtosPagos = (codigos: string[]) =>
  PRODUTOS.filter((p) => {
    const codigo = process.env[p.env]?.trim();
    return !!codigo && codigos.includes(codigo);
  });

// Os itens de um produto. Arquivo que falta vira aviso no registro e item indisponível: o resto da compra segue valendo.
export async function itensDe(p: Produto): Promise<ItemDaCompra[]> {
  const itens = typeof p.itens === "function" ? await p.itens() : p.itens;
  return Promise.all(
    itens.map(async (i) => {
      try {
        if (!(await stat(/* turbopackIgnore: true */ caminho(i.arquivo))).isFile()) throw new Error("não é um arquivo");
        return { ...i, disponivel: true };
      } catch (e) {
        registrarErro(`[kit] falta o arquivo "${i.arquivo}" (${p.nome}):`, e);
        return { ...i, disponivel: false };
      }
    }),
  );
}

// O que a página mostra. A planilha das fichas é a do kit com uma aba a mais: quem comprou os dois vê só ela, para não
// preencher a errada. Se ela faltar na pasta, a do kit continua à mostra. O download da comum segue valendo pelo endereço.
export async function compraNaPagina(pagos: Produto[]) {
  const compra = await Promise.all(pagos.map(async (p) => ({ ...p, itens: await itensDe(p) })));
  const kit = compra.find((p) => p.env === "KIT_STRIPE_PRODUCT_ID");
  const fichas = compra.find((p) => p.env === "FICHAS_STRIPE_PRODUCT_ID");
  if (kit && fichas?.itens.some((i) => ehPlanilha(i) && i.disponivel)) {
    kit.itens = kit.itens.filter((i) => !ehPlanilha(i));
    kit.orientacao = "Comece pelo guia: ele mostra como preencher a planilha, uma aba de cada vez. A sua planilha já vem com as fichas, logo abaixo.";
  }
  return compra;
}

// Só procura dentro do que foi pago: quem comprou um produto não baixa o outro. O nome vindo do endereço é comparado com
// a lista da pasta, nunca usado como caminho.
export async function itemPago(pagos: Produto[], id: string, nome?: string): Promise<ItemDaCompra | undefined> {
  for (const p of pagos) {
    const achado = (await itensDe(p)).find((i) => i.id === id && i.nome === nome);
    if (achado) return achado;
  }
}

export const caminhoDoItem = (i: Item) => caminho(i.arquivo);

const juntar = (partes: string[]) => partes.join(" e ").replace(/ e (?=.* e )/g, ", ");

export const nomesDe = (ps: Produto[]) => juntar(ps.map((p) => p.nome));

// "Seu Kit Preço Certo está pronto" ou "Seu Kit Preço Certo e suas Fichas de montagem estão prontos".
export const partesDoTitulo = (ps: Produto[]) => ({
  donos: ps.map((p, i) => ({ antes: i === 0 ? p.posse : `${i === ps.length - 1 ? " e " : ", "}${p.posse[0].toLowerCase()}${p.posse.slice(1)}`, marca: p.marca })),
  verbo: ps.length === 1 ? ps[0].pronto : "estão prontos",
});
export const tituloDe = (ps: Produto[]) => {
  const { donos, verbo } = partesDoTitulo(ps);
  return `${donos.map((d) => `${d.antes} ${d.marca}`).join("")} ${verbo}`;
};
