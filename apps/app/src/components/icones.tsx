// Ícones de traço (24x24, currentColor), no mesmo padrão da Central.
type Props = { tamanho?: number; className?: string };

function Svg({ tamanho = 22, className, children }: Props & { children: React.ReactNode }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {children}
    </svg>
  );
}

export const IconeHoje = (p: Props) => (
  <Svg {...p}><circle cx="12" cy="12" r="8" /><path d="M12 8v4l2.5 2" /></Svg>
);
export const IconePessoas = (p: Props) => (
  <Svg {...p}><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19c.6-3 2.7-4.5 5.5-4.5s4.9 1.5 5.5 4.5" /><path d="M16 5.2a3 3 0 0 1 0 5.6M17.5 14.7c1.7.5 2.7 2 3 4.3" /></Svg>
);
export const IconeSetores = (p: Props) => (
  <Svg {...p}><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></Svg>
);
export const IconeEquipamentos = (p: Props) => (
  <Svg {...p}><rect x="6" y="3" width="12" height="18" rx="2" /><path d="M6 10h12M9 6v2M9 13v3" /></Svg>
);
export const IconeAssinatura = (p: Props) => (
  <Svg {...p}><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M3 10h18M7 15h3" /></Svg>
);
export const IconeCopiar = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 18}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h8" /></Svg>
);
export const IconeCheck = (p: Props) => (
  <Svg {...p} tamanho={p.tamanho ?? 18}><path d="m5 12.5 4.5 4.5L19 7.5" /></Svg>
);
