import { FUNDOS, indice, iniciaisDaLoja } from "@/lib/visual";

export function iniciais(nome: string) {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  if (p.length === 0) return "?";
  return ((p[0][0] ?? "") + (p.length > 1 ? (p[p.length - 1][0] ?? "") : "")).toUpperCase();
}

const PESSOA = ["bg-salvia", "bg-iniciais", "bg-rosa-iniciais", "bg-linha"] as const;

// Cor estável por pessoa (a partir do nome), sempre da paleta da marca.
export function Avatar({ nome, tamanho = 36, cor, className = "" }: { nome: string; tamanho?: number; cor?: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`flex flex-none items-center justify-center rounded-full font-bold text-espresso ${cor ?? PESSOA[indice(nome, PESSOA.length)]} ${className}`}
      style={{ width: tamanho, height: tamanho, fontSize: tamanho >= 44 ? 15 : tamanho >= 36 ? 13 : 12 }}
    >
      {iniciais(nome)}
    </span>
  );
}

// Quadradinho com as iniciais da loja (cartão da loja, seletor de lojas).
export function IniciaisLoja({ nome, tamanho = 40 }: { nome: string; tamanho?: number }) {
  return (
    <span
      aria-hidden="true"
      className={`flex flex-none items-center justify-center font-titulo font-semibold ${FUNDOS[indice(nome, FUNDOS.length)]}`}
      style={{ width: tamanho, height: tamanho, borderRadius: tamanho >= 50 ? 16 : 12, fontSize: tamanho >= 50 ? 20 : 16 }}
    >
      {iniciaisDaLoja(nome)}
    </span>
  );
}
