import { redirect } from "next/navigation";
import { getSessao } from "@/lib/sessao";
import { lojasDaPessoa } from "@/lib/contexto";
import { ROTULO_PAPEL } from "@/lib/permissoes";
import { CartaoAuth } from "@/components/cartao-auth";
import { escolherLoja } from "./actions";

export const metadata = { title: "Escolha a loja" };
export const dynamic = "force-dynamic";

export default async function LojasPage() {
  const sessao = await getSessao();
  if (!sessao) redirect("/login");
  const lojas = await lojasDaPessoa(sessao.identityId);
  if (lojas.length <= 1) redirect("/");
  return (
    <CartaoAuth titulo="Qual loja hoje?" subtitulo="Você tem acesso a mais de uma loja. Escolha onde quer trabalhar.">
      <ul className="space-y-3">
        {lojas.map((l) => (
          <li key={l.tenantId}>
            <form action={escolherLoja.bind(null, l.tenantId)}>
              <button className="flex w-full items-center justify-between gap-3 rounded-xl border-2 border-borda bg-marfim px-4 py-3 text-left transition hover:border-espresso">
                <span className="font-semibold">{l.nome}</span>
                <span className="pill pill-neutro">{ROTULO_PAPEL[l.papel]}</span>
              </button>
            </form>
          </li>
        ))}
      </ul>
    </CartaoAuth>
  );
}
