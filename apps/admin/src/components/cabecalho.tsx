export function Cabecalho({ titulo, subtitulo, children }: { titulo: string; subtitulo?: string; children?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="flex flex-col gap-0.5">
        <h1 className="text-[34px] leading-[1.1]">{titulo}</h1>
        {subtitulo && <p className="text-suave">{subtitulo}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2.5">{children}</div>}
    </header>
  );
}

export function VazioExplicado({ titulo, children }: { titulo: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1 px-4 py-10 text-center">
      <p className="font-titulo text-lg font-semibold">{titulo}</p>
      {children && <p className="max-w-md text-[15px] text-suave">{children}</p>}
    </div>
  );
}
