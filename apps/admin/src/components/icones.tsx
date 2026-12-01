// Ícones de traço, copiados da referência de design (24x24, currentColor).
type Props = { tamanho?: number; espessura?: number; className?: string };

function Svg({ tamanho = 22, espessura = 2, className, children }: Props & { children: React.ReactNode }) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={espessura}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {children}
    </svg>
  );
}

export const IconePainel = (p: Props) => (
  <Svg {...p}>
    <rect x="4" y="4" width="7" height="7" rx="1.5" />
    <rect x="13" y="4" width="7" height="7" rx="1.5" />
    <rect x="4" y="13" width="7" height="7" rx="1.5" />
    <rect x="13" y="13" width="7" height="7" rx="1.5" />
  </Svg>
);
export const IconeLeads = (p: Props) => (
  <Svg {...p}>
    <circle cx="10" cy="8.5" r="3.2" />
    <path d="M4 19.5c.7-3.3 3-5 6-5s5.3 1.7 6 5" />
    <path d="M18.5 7v5M16 9.5h5" />
  </Svg>
);
export const IconeClientes = (p: Props) => (
  <Svg {...p}>
    <path d="M4 9.5l1.5-5h13l1.5 5" />
    <path d="M5 9.5v10h14v-10" />
    <path d="M4 9.5h16" />
    <path d="M10 19.5v-5h4v5" />
  </Svg>
);
export const IconePlanos = (p: Props) => (
  <Svg {...p}>
    <path d="M12 4l8 4-8 4-8-4z" />
    <path d="M4 12l8 4 8-4" />
    <path d="M4 16l8 4 8-4" />
  </Svg>
);
export const IconeAssinaturas = (p: Props) => (
  <Svg {...p}>
    <rect x="3.5" y="6" width="17" height="12" rx="2" />
    <path d="M3.5 10h17" />
    <path d="M7 14.5h4" />
  </Svg>
);
export const IconeChamados = (p: Props) => (
  <Svg {...p}>
    <path d="M4.5 4.5h15v11h-8l-4.5 3.5v-3.5h-2.5z" />
    <path d="M8.5 8.5h7M8.5 11.5h4" />
  </Svg>
);
export const IconeConfig = (p: Props) => (
  <Svg {...p}>
    <path d="M5 7h9M18 7h1M5 17h1M10 17h9" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="8" cy="17" r="2" />
  </Svg>
);
export const IconeCheck = (p: Props) => (
  <Svg tamanho={16} espessura={2.8} {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Svg>
);
export const IconeSeta = (p: Props) => (
  <Svg tamanho={18} espessura={2.4} {...p}>
    <path d="M6 9.5l6 6 6-6" />
  </Svg>
);
export const IconeAlerta = (p: Props) => (
  <Svg tamanho={20} espessura={2.3} {...p}>
    <path d="M12 4.5l8.5 15h-17z" />
    <path d="M12 10.5v4" />
    <path d="M12 17.2v.1" />
  </Svg>
);
export const IconeRelogio = (p: Props) => (
  <Svg tamanho={20} espessura={2.3} {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </Svg>
);
export const IconeCalendario = (p: Props) => (
  <Svg tamanho={20} espessura={2.3} {...p}>
    <rect x="4" y="5.5" width="16" height="14" rx="2" />
    <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
  </Svg>
);
export const IconeMais = (p: Props) => (
  <Svg tamanho={20} espessura={2.4} {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);
export const IconeCopiar = (p: Props) => (
  <Svg tamanho={18} espessura={2.2} {...p}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V6a2 2 0 0 1 2-2h9" />
  </Svg>
);
export const IconeChave = (p: Props) => (
  <Svg tamanho={18} espessura={2.2} {...p}>
    <circle cx="8" cy="15" r="4" />
    <path d="M10.8 12.2L20 3M16.5 6.5l3 3M14 9l2 2" />
  </Svg>
);
export const IconePausa = (p: Props) => (
  <Svg tamanho={18} espessura={2.6} {...p}>
    <path d="M9 6v12M15 6v12" />
  </Svg>
);
export const IconeGirando = (p: Props) => (
  <Svg tamanho={20} espessura={2.4} {...p}>
    <path d="M12 3a9 9 0 1 0 9 9" />
  </Svg>
);
