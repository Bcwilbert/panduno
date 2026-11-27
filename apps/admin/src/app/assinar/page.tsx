import { prisma } from "@/lib/db";
import { recursosDoPlano } from "@/lib/planos";
import { FormAssinar, type PlanoPublico } from "./form";

export const dynamic = "force-dynamic";

export default async function AssinarPage({ searchParams }: { searchParams: Promise<{ plano?: string }> }) {
  const { plano: slug } = await searchParams;
  const planos = await prisma.plan.findMany({
    where: { ativo: true, stripePriceId: { not: null } },
    orderBy: { precoCentavos: "asc" },
  });
  const lista: PlanoPublico[] = planos.map((p) => ({
    id: p.id,
    nome: p.nome,
    slug: p.slug,
    descricao: p.descricao,
    precoCentavos: p.precoCentavos,
    intervalo: p.intervalo,
    trialDias: p.trialDias,
    fidelidadeMeses: p.fidelidadeMeses,
    destaque: p.destaque,
    recursos: recursosDoPlano(p.recursos),
  }));
  const inicial = lista.find((p) => p.slug === slug)?.id ?? lista.find((p) => p.destaque)?.id ?? lista[0]?.id ?? "";

  return (
    <div className="space-y-8">
      <div className="max-w-2xl">
        <h1 className="text-3xl">Escolha seu plano</h1>
        <p className="mt-2 text-espresso/80">
          Preço fechado, sem taxa de adesão, cobrado mês a mês no cartão. Quanto maior o compromisso, menor a mensalidade. Você informa o cartão agora e só é cobrado quando o teste grátis acabar.
        </p>
      </div>
      {lista.length === 0 ? (
        <p className="cartao">Os planos ainda não estão disponíveis. Fale com a gente em contato@panduno.com.br.</p>
      ) : (
        <FormAssinar planos={lista} inicial={inicial} />
      )}
    </div>
  );
}
