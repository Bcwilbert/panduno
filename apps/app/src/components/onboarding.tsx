import Link from "next/link";

// Cartão de retomada no Início (onboarding-ia, ticket 05). Fica dentro de uma tela antiga, então segue os cartões do
// Início (canto 20, borda 2 px), e não o canto 28 das telas novas (decisão 3 do FrontEnd).
export function CartaoRetomada() {
  return (
    <section aria-labelledby="t-retomada" className="flex flex-col gap-4 rounded-[20px] border-2 border-borda bg-white p-5 md:flex-row md:items-center">
      <span className="flex h-14 w-14 flex-none items-center justify-center rounded-2xl bg-salvia-claro" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/simbolo-micro.svg" alt="" width={40} height={40} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span id="t-retomada" className="text-lg font-bold leading-6">Vamos terminar de conhecer a sua loja?</span>
        <span className="text-suave">Faltam poucas perguntas.</span>
      </span>
      <Link href="/conhecer-a-loja" className="inline-flex h-[52px] w-full items-center justify-center rounded-xl bg-terracota-escuro px-6 font-semibold text-white transition hover:bg-rosa-texto md:w-auto">
        Continuar conversa
      </Link>
    </section>
  );
}
