import Link from "next/link";
import { redirect } from "next/navigation";
import { CascaLoja } from "@/components/casca-loja";
import { Logo } from "@/components/panda";
import { SuporteProvider } from "@/components/suporte";
import { lojasDaPessoa } from "@/lib/contexto";
import { lerResolucao } from "@/lib/loja";
import { contagensMenu } from "@/lib/loja/hoje";

export const dynamic = "force-dynamic";

// Chamados de suporte abrem em qualquer estado da loja: com a loja pronta dentro da moldura normal; em preparação ou
// pausada (justo quando a pessoa precisa de ajuda) numa moldura simples, sem abrir nada da loja.
export default async function ChamadosLayout({ children }: { children: React.ReactNode }) {
  const r = await lerResolucao();
  if (!r) redirect("/login");
  const { resolucao, sessao } = r;
  if (resolucao.tipo === "ok") {
    const varias = (await lojasDaPessoa(sessao.identityId)).length > 1;
    const c = await contagensMenu(resolucao.ctx);
    return <CascaLoja ctx={resolucao.ctx} varias={varias} contadores={{ revisao: c.revisao, planos: c.planos }}>{children}</CascaLoja>;
  }
  if (resolucao.tipo === "seletor") redirect("/lojas");
  if (resolucao.tipo === "sem_loja") redirect("/preparando");
  return (
    <SuporteProvider nomeLoja={resolucao.nomeLoja}>
      <div className="min-h-screen bg-creme">
        <header className="mx-auto flex w-full max-w-[1120px] items-center justify-between gap-3 px-5 pt-4 lg:px-10 lg:pt-6">
          <Logo className="-ml-1.5" />
          <Link href="/preparando" className="link-texto">Voltar</Link>
        </header>
        <main className="mx-auto flex w-full max-w-[640px] flex-col gap-4 px-5 pb-10 pt-3 lg:max-w-[1120px] lg:gap-6 lg:px-10 lg:pt-6">{children}</main>
      </div>
    </SuporteProvider>
  );
}
