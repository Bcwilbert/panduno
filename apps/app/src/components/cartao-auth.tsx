// Moldura das telas sem loja (entrar, convite, seletor, preparando).
export function CartaoAuth({ titulo, subtitulo, children }: { titulo: string; subtitulo?: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-horizontal.svg" alt="Panduno" className="mx-auto mb-8 h-12" />
        <div className="cartao !rounded-3xl">
          <h1 className="mb-1 text-[26px]">{titulo}</h1>
          {subtitulo && <p className="mb-5 text-[15px] text-suave">{subtitulo}</p>}
          {children}
        </div>
      </div>
    </main>
  );
}
