import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { registrarErro } from "@/lib/log";

// O que a central entrega depois do pagamento. Cada produto é ligado pela variável com o código dele na Stripe (prod_...);
// sem ela, fica desligado. Os arquivos ficam na pasta KIT_DIR do servidor, nunca no git nem na imagem, que são públicos.

export type Item = {
  // Endereço do download: /api/kit/<id>.
  id: string;
  pagina?: string; // não é download: abre no navegador, neste endereço, que já está em e-mails enviados e não muda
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
  // Ainda não está à venda: fica fora do Painel até o código ser preenchido. Sem este campo, faltar o código é defeito e o
  // Painel avisa.
  preparando?: true;
};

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
    orientacao: "Baixe a planilha e o guia. Comece pelo guia: ele mostra como preencher a planilha, uma aba de cada vez. Na hora dos ingredientes, o comando que lê a nota do mercado digita por você.",
    noEmail: "Baixe a planilha e o guia e abra o comando da nota nesta página:",
    itens: [
      { id: "planilha", arquivo: "planilha.xlsx", baixarComo: "Planilha Preço Certo.xlsx", titulo: "Planilha Preço Certo", texto: "Contas, ingredientes, pratos, resumo e a comparação entre iFood, 99Food e Keeta. Abre no Excel e no Google Planilhas.", botao: "Baixar a planilha" },
      { id: "guia", arquivo: "guia.pdf", baixarComo: "Guia Preço Certo.pdf", titulo: "Guia Preço Certo", texto: "O passo a passo em PDF, das contas do mês ao preço de cada prato.", botao: "Baixar o guia" },
      { id: "nota-pagina", pagina: "/kit/comando-da-nota", arquivo: "comando-da-nota.html", baixarComo: "", titulo: "Comando que lê a nota", texto: "Fotografe a nota do mercado e mande para a sua IA. Ela devolve a lista pronta para colar na planilha. Confira os preços antes de usar.", botao: "Abrir o comando" },
    ],
  },
  {
    chave: "fichas-de-montagem",
    env: "FICHAS_STRIPE_PRODUCT_ID",
    nome: "Fichas de montagem",
    posse: "Suas",
    marca: "Fichas de montagem",
    pronto: "estão prontas",
    orientacao: "A Planilha Preço Certo com Fichas tem tudo da planilha do kit e mais a aba 6 Ficha. Escolha o prato na célula amarela e imprima em Arquivo, Imprimir. As Fichas de exemplo mostram como fica uma folha preenchida.",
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
    orientacao: "Comece pela página dos comandos. Abra no navegador do celular e salve nos favoritos: o link continua valendo. Na hora do movimento, toque em \"40 mensagens prontas\".",
    noEmail: "Abra os comandos e baixe o PDF nesta página:",
    itens: [
      { id: "texto-pagina", pagina: "/kit/texto-certo", arquivo: "texto-certo.html", baixarComo: "", titulo: "Página dos comandos e das mensagens", texto: "Nos comandos, preencha os campos, copie e cole na sua IA. As mensagens de WhatsApp são só copiar e mandar. O que você preenche fica guardado só no seu navegador.", botao: "Abrir os comandos" },
      { id: "texto-pdf", arquivo: "texto-certo.pdf", baixarComo: "Kit Texto Certo.pdf", titulo: "Kit Texto Certo em PDF", texto: "Os mesmos comandos e as 40 mensagens, para guardar ou imprimir.", botao: "Baixar o PDF" },
    ],
  },
  {
    chave: "motion-no-papo",
    env: "MOTION_STRIPE_PRODUCT_ID",
    preparando: true,
    nome: "Motion no Papo",
    posse: "Seu",
    marca: "Motion no Papo",
    pronto: "está pronto",
    orientacao: "Comece pelo guia. Depois baixe o arquivo para a sua IA e abra a página dos comandos: você anexa um e cola o outro. Na primeira vez, prefira o computador.",
    noEmail: "Baixe os arquivos e abra os comandos nesta página:",
    itens: [
      { id: "motion-guia", arquivo: "motion/guia.pdf", baixarComo: "Motion no Papo - Comece aqui.pdf", titulo: "Comece aqui", texto: "O guia em PDF, com o passo a passo para preparar a sua IA e pedir o primeiro vídeo.", botao: "Baixar o guia" },
      // O texto de comando procura por este nome: não mudar.
      { id: "motion-arquivo", arquivo: "motion/motion-no-papo.zip", baixarComo: "motion-no-papo.zip", titulo: "Arquivo para a sua IA", texto: "Anexe este arquivo na conversa com a sua IA. Não precisa abrir nem mudar o nome.", botao: "Baixar o arquivo" },
      { id: "motion-pagina", pagina: "/kit/motion-no-papo", arquivo: "motion/comandos.html", baixarComo: "", titulo: "Página dos comandos", texto: "Os textos para copiar e colar na sua IA. Salve nos favoritos: o link continua valendo.", botao: "Abrir os comandos" },
      { id: "motion-completo", arquivo: "motion/completo.zip", baixarComo: "Motion no Papo completo.zip", titulo: "Pacote completo", texto: "Tudo em um arquivo só, com os vídeos de exemplo. É grande: baixe no computador. Este não serve para anexar na IA.", botao: "Baixar o pacote completo" },
    ],
  },
];

// Os produtos grátis, só para o resumo do Painel. `interesse` é o texto que o formulário do site grava em Lead.
export const GRATIS = [
  { chave: "checklist", nome: "Checklist da cozinha", interesse: "Checklist grátis" },
  { chave: "calculadora-do-prato", nome: "Calculadora do Prato", interesse: "Calculadora do Prato" },
  { chave: "resposta-certa", nome: "Resposta Certa", interesse: "Resposta Certa" },
  { chave: "avisos-em-video", nome: "Avisos em vídeo", interesse: "Avisos em vídeo" },
];

// Os produtos ligados que estão entre os códigos pagos.
export const produtosPagos = (codigos: string[]) =>
  PRODUTOS.filter((p) => {
    const codigo = process.env[p.env]?.trim();
    return !!codigo && codigos.includes(codigo);
  });

const listar = async (p: Produto) => (typeof p.itens === "function" ? p.itens() : p.itens);

export const temPlanilha = async (ps: Produto[]) => (await Promise.all(ps.map(listar))).flat().some(ehPlanilha);

// Os itens de um produto. Arquivo que falta vira aviso no registro e item indisponível: o resto da compra segue valendo.
export async function itensDe(p: Produto): Promise<ItemDaCompra[]> {
  const itens = await listar(p);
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
