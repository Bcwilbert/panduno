import { Logo, PandaCirculo, Simbolo } from "@/components/panda";

// Entrar, esqueci a senha e redefinir: no celular uma coluna com o símbolo; no computador, painel verde com o panda e o formulário ao lado.
export function MolduraEntrada({
  titulo,
  subtitulo,
  rodape,
  children,
}: {
  titulo: string;
  subtitulo?: string;
  rodape?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen bg-creme">
      <aside className="hidden flex-1 basis-1/2 flex-col bg-salvia-claro px-14 pb-12 pt-8 lg:flex">
        <Logo />
        <div className="flex flex-1 flex-col items-center justify-center gap-7 text-center">
          <PandaCirculo diametro={300} />
          <div className="flex flex-col gap-2">
            <span className="font-titulo text-[34px] font-semibold leading-[1.15]">Portal da Loja</span>
            <span className="max-w-[400px] text-lg text-salvia-texto">Setores, equipe e equipamentos da sua loja em um só lugar.</span>
          </div>
        </div>
      </aside>
      <main className="flex flex-1 basis-1/2 flex-col items-center px-6 pb-7 pt-10 lg:justify-center lg:p-10">
        <div className="flex w-full max-w-[440px] flex-1 flex-col gap-[18px] lg:max-w-[420px] lg:flex-none">
          <Simbolo tamanho={112} className="self-center lg:hidden" />
          <div className="flex flex-col gap-1 text-center lg:text-left">
            <h1 className="text-[34px] leading-[1.1] lg:text-[42px]">{titulo}</h1>
            {subtitulo && <p className="text-suave">{subtitulo}</p>}
          </div>
          {children}
          {rodape}
        </div>
      </main>
    </div>
  );
}
