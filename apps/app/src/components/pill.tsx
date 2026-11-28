export type Tom = "verde" | "mel" | "vermelho" | "bege" | "neutro";

export function Pill({ tom = "neutro", children, className = "" }: { tom?: Tom; children: React.ReactNode; className?: string }) {
  return <span className={`pill pill-${tom} ${className}`}>{children}</span>;
}
