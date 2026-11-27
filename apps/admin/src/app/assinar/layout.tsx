export const metadata = { title: "Assine o Panduno", robots: { index: false, follow: false } };

export default function AssinarLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-espresso/10 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <a href="https://panduno.com.br">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-horizontal.svg" alt="Panduno" className="h-9" />
          </a>
          <span className="text-xs text-espresso/60">Pagamento seguro pela Stripe</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10">{children}</main>
      <footer className="border-t border-espresso/10 py-6 text-center text-xs text-espresso/60">
        Dúvidas? Fale com a gente em contato@panduno.com.br
      </footer>
    </div>
  );
}
