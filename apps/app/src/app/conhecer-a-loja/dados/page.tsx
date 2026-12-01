import Link from "next/link";
import { redirect } from "next/navigation";
import { exigirLoja } from "@/lib/loja";
import { situacaoOnboarding } from "@/lib/onboarding/conversa";
import { nomeDoFornecedor } from "@/lib/onboarding/regras";
import { IconeSeta2 } from "@/components/icones";
import { ListaDoAviso } from "../aviso";

export const metadata = { title: "Como seus dados são usados" };
export const dynamic = "force-dynamic";

// "Como seus dados são usados": o mesmo aviso da apresentação, para consulta a qualquer momento da conversa.
// A política de privacidade completa ainda não foi publicada (pendência registrada no PR).
export default async function DadosDaConversaPage() {
  const ctx = await exigirLoja();
  const s = await situacaoOnboarding(ctx);
  if (!s.elegivel) redirect("/");
  return (
    <div className="bb-tela">
      <main className="mx-auto flex w-full max-w-[720px] flex-col gap-5 px-5 py-8">
        <Link href="/conhecer-a-loja" className="bb-link gap-2 self-start"><IconeSeta2 />Voltar à conversa</Link>
        <h1 className="bb-titulo">Como seus dados são usados</h1>
        <ListaDoAviso fornecedor={nomeDoFornecedor(s.fornecedorAtual)} />
      </main>
    </div>
  );
}
