const CORES = ["#A8B795", "#FFD89F", "#FFC9BC", "#EEE5D6"];

export function iniciais(nome: string) {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  if (p.length === 0) return "?";
  return ((p[0][0] ?? "") + (p.length > 1 ? (p[p.length - 1][0] ?? "") : "")).toUpperCase();
}

// Cor estável por pessoa (a partir do nome), sempre da paleta da marca.
export function Avatar({ nome, tamanho = 36 }: { nome: string; tamanho?: number }) {
  let h = 0;
  for (const ch of nome) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden="true"
      className="flex flex-none items-center justify-center rounded-full font-bold text-espresso"
      style={{ width: tamanho, height: tamanho, background: CORES[h % CORES.length], fontSize: tamanho > 36 ? 14 : 13 }}
    >
      {iniciais(nome)}
    </span>
  );
}
