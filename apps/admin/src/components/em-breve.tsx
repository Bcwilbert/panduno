export function EmBreve({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div>
      <h1 className="mb-4 text-2xl">{titulo}</h1>
      <div className="cartao max-w-xl">
        <span className="rounded bg-mel/90 px-2 py-0.5 text-xs font-semibold">em breve</span>
        <p className="mt-3 text-sm text-espresso/80">{texto}</p>
      </div>
    </div>
  );
}
