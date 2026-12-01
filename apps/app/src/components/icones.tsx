// Ícones de traço (24x24, currentColor). Os desenhos vêm das telas de referência do portal da loja.
type Props = { tamanho?: number; className?: string; traco?: number };

function Svg({ tamanho = 22, traco = 2, className, children }: Props & { children: React.ReactNode }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={traco} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`flex-none ${className ?? ""}`}>
      {children}
    </svg>
  );
}

export const IconeHoje = (p: Props) => (
  <Svg {...p}><rect x="4" y="5.5" width="16" height="14" rx="2" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /><path d="M9 14.5l2 2 4-4" /></Svg>
);
export const IconeInicio = (p: Props) => (
  <Svg {...p}><path d="M4 11l8-6.5 8 6.5" /><path d="M6 9.5V19a1 1 0 001 1h3.5v-5.5h3V20H17a1 1 0 001-1V9.5" /></Svg>
);
export const IconePessoas = (p: Props) => (
  <Svg {...p}><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19.5c.6-3.2 2.7-5 5.5-5s4.9 1.8 5.5 5" /><path d="M16 6.2a3 3 0 010 5.6M17.5 14.8c1.7.6 2.7 2.2 3 4.7" /></Svg>
);
export const IconeSetores = (p: Props) => (
  <Svg {...p}><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></Svg>
);
export const IconeEquipamentos = (p: Props) => (
  <Svg {...p}><rect x="6" y="3.5" width="12" height="17" rx="2" /><path d="M6 10h12M9.5 6.5v1.5M9.5 13v2.5" /></Svg>
);
export const IconeAssinatura = (p: Props) => (
  <Svg {...p}><rect x="3.5" y="6" width="17" height="12" rx="2" /><path d="M3.5 10h17M7 14.5h3" /></Svg>
);
export const IconeRevisao = (p: Props) => (
  <Svg {...p}><rect x="5.5" y="4.5" width="13" height="16" rx="2" /><path d="M9 4.5h6V7H9zM9 13.5l2 2 4-4" /></Svg>
);
export const IconePlanos = (p: Props) => (
  <Svg {...p}><path d="M6 20.5v-16M6 5h11l-2.5 3.5L17 12H6" /></Svg>
);
export const IconeModelos = (p: Props) => (
  <Svg {...p}><path d="M9 7h10M9 12h10M9 17h10M5 7h.1M5 12h.1M5 17h.1" /></Svg>
);
export const IconeAgenda = (p: Props) => (
  <Svg {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></Svg>
);
export const IconeMaisMenu = (p: Props) => (
  <Svg {...p} traco={p.traco ?? 3}><path d="M5 12h.1M12 12h.1M19 12h.1" /></Svg>
);
export const IconeAlerta = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 22} traco={p.traco ?? 2.4}><path d="M12 4.5l8.5 15h-17z" /><path d="M12 10.5v4M12 17.2v.1" /></Svg>
);
export const IconeCamera = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 18}><path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3v10H4z" /><circle cx="12" cy="13.5" r="3.2" /></Svg>
);
export const IconeRelogio = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 16} traco={p.traco ?? 2.4}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></Svg>
);
export const IconeX = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 20} traco={p.traco ?? 2.6}><path d="M6 6l12 12M18 6L6 18" /></Svg>
);
export const IconeInterrogacao = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 20} traco={p.traco ?? 2.6}><path d="M9.2 9a3 3 0 115 2c-.9.8-2.2 1.4-2.2 3M12 17.5v.1" /></Svg>
);
export const IconeSeta2 = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 20}><path d="M15 6l-6 6 6 6" /></Svg>
);
export const IconeSuporte = (p: Props) => (
  <Svg {...p}><path d="M4.5 5.5h15v10.5h-8l-4.5 3.5v-3.5h-2.5z" /></Svg>
);
export const IconeSuporteConversa = (p: Props) => (
  <Svg {...p} traco={2.2}><path d="M4.5 18.5l1.2-3.6A7.5 7.5 0 1 1 9 18l-4.5.5z" /></Svg>
);
export const IconeChamados = (p: Props) => (
  <Svg {...p}><path d="M4.5 4.5h15v11h-8l-4.5 3.5v-3.5h-2.5z" /><path d="M8.5 8.5h7M8.5 11.5h4" /></Svg>
);
export const IconeImagem = (p: Props) => (
  <Svg {...p}><rect x="4" y="5" width="16" height="14" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="M20 16l-4.5-4.5L7 19" /></Svg>
);
export const IconeSair = (p: Props) => (
  <Svg {...p}><path d="M10 4.5H6.5a2 2 0 00-2 2v11a2 2 0 002 2H10" /><path d="M14.5 8l4 4-4 4M18.5 12H9.5" /></Svg>
);
export const IconeSetaDireita = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 20} traco={p.traco ?? 2.4}><path d="M9.5 6l6 6-6 6" /></Svg>
);
export const IconeSetaBaixo = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 18} traco={p.traco ?? 2.4}><path d="M6 9.5l6 6 6-6" /></Svg>
);
export const IconeTrocar = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 20} traco={p.traco ?? 2.2}><path d="M8 9.5l4-4 4 4M8 14.5l4 4 4-4" /></Svg>
);
export const IconeSeta = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 18} traco={p.traco ?? 2.4}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>
);
export const IconeMais = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 20} traco={p.traco ?? 2.6}><path d="M12 5v14M5 12h14" /></Svg>
);
export const IconeFechar = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 22}><path d="M6 6l12 12M18 6L6 18" /></Svg>
);
export const IconeLapis = (p: Props) => (
  <Svg {...p}><path d="M4.5 19.5l3.8-.9L19 7.9 16.1 5 5.4 15.7z" /></Svg>
);
export const IconeCheck = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 18}><path d="m5 12.5 4.5 4.5L19 7.5" /></Svg>
);
export const IconePausa = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 36} traco={p.traco ?? 2.6}><path d="M9 5.5v13M15 5.5v13" /></Svg>
);
export const IconeEscudo = (p: Props) => (
  <Svg {...p} traco={2.2}><path d="M12 3.5l7 2.6v5.4c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9V6.1l7-2.6z" /><path d="M8.8 12.2l2.3 2.3 4.1-4.4" /></Svg>
);
export const IconeAtualizar = (p: Props) => (
  <Svg {...p} traco={2.2}><path d="M5 12a7 7 0 0 1 12-4.9L19 9" /><path d="M19 4.5V9h-4.5" /><path d="M19 12a7 7 0 0 1-12 4.9L5 15" /><path d="M5 19.5V15h4.5" /></Svg>
);
export const IconeInfo = (p: Props) => (
  <Svg {...p} traco={2.2}><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.6v.2" /></Svg>
);
export const IconePessoa = (p: Props) => (
  <Svg {...p} traco={2.2}><circle cx="12" cy="8.5" r="3.5" /><path d="M5 19.5c1-3.4 3.7-5 7-5s6 1.6 7 5" /></Svg>
);
export const IconeCelular = (p: Props) => (
  <Svg {...p}><rect x="7" y="3" width="10" height="18" rx="2.5" /><path d="M11 17.5h2" /></Svg>
);
export const IconeEnvelope = (p: Props) => (
  <Svg {...p}><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="M4 7l8 6 8-6" /></Svg>
);
export const IconeChama = (p: Props) => (
  <Svg {...p}><path d="M12 3.5c.5 3 4.5 4.8 4.5 9a4.5 4.5 0 01-9 0c0-1.8.8-3 2-4 .2 1.3.8 2 1.5 2.2C11 8.5 11 6 12 3.5z" /></Svg>
);
export const IconeCopiar = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 18}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h8" /></Svg>
);

// Ícones dos setores: cozinha, salão e caixa vêm da referência; os demais seguem o mesmo traço.
export const IconeCozinha = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 26}><path d="M5 10h14v6a3 3 0 01-3 3H8a3 3 0 01-3-3z" /><path d="M3 10h18M9 6.5c0-1 1-1 1-2M14 6.5c0-1 1-1 1-2" /></Svg>
);
export const IconeSalao = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 26}><path d="M7 3.5v17M5 3.5v4a2 2 0 004 0v-4" /><path d="M17 20.5v-8h-3c0-4 1-7 3-9z" /></Svg>
);
export const IconeCaixa = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 26}><rect x="3.5" y="6" width="17" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M7 9.5v.1M17 14.5v.1" /></Svg>
);
export const IconeBar = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 26}><path d="M5 4.5h14l-7 8z" /><path d="M12 12.5v7M8.5 19.5h7" /></Svg>
);
export const IconeEstoque = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 26}><path d="M4 8l8-4 8 4v8l-8 4-8-4z" /><path d="M4 8l8 4 8-4M12 12v8" /></Svg>
);
export const IconePrecificacao = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 26}><path d="M3.5 12.2V4.5a1 1 0 011-1h7.7a1 1 0 01.7.3l7.3 7.3a1 1 0 010 1.4l-7.4 7.4a1 1 0 01-1.4 0L3.8 12.9a1 1 0 01-.3-.7z" /><circle cx="8" cy="8" r="1.4" /></Svg>
);
export const IconeDelivery = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 26}><circle cx="6.5" cy="16.5" r="2.5" /><circle cx="17.5" cy="16.5" r="2.5" /><path d="M9 16.5h6l-2.5-7H9M7 9.5H5M15.5 9.5L17.5 16" /></Svg>
);
export const IconeLimpeza = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 26}><path d="M12 3.5l1.6 4.4 4.4 1.6-4.4 1.6L12 15.5l-1.6-4.4L6 9.5l4.4-1.6zM18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8z" /></Svg>
);

const POR_PALAVRA: [RegExp, (p: Props) => React.ReactElement][] = [
  [/cozinha|produ[cç][aã]o|confeit|padaria/i, IconeCozinha],
  [/sal[aã]o|atendimento|mesa/i, IconeSalao],
  [/caixa|financeiro|balc[aã]o/i, IconeCaixa],
  [/bar|bebida/i, IconeBar],
  [/estoque|dep[oó]sito|almoxar/i, IconeEstoque],
  [/delivery|entrega|expedi/i, IconeDelivery],
  [/limpeza|higien/i, IconeLimpeza],
];

export function IconeDoSetor({ nome, tamanho }: { nome: string; tamanho?: number }) {
  const achado = POR_PALAVRA.find(([re]) => re.test(nome));
  const Ico = achado ? achado[1] : IconeSetores;
  return <Ico tamanho={tamanho ?? 26} />;
}
export const IconeMenos = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 16} traco={p.traco ?? 2.4}><path d="M6 12h12" /></Svg>
);
