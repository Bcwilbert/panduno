import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { exigirAcesso } from "@/lib/sessao";
import { Cabecalho } from "@/components/cabecalho";
import { centavosParaTexto, recursosDoPlano } from "@/lib/planos";
import { FormPlano } from "../form";

export const metadata = { title: "Editar plano" };

export default async function EditarPlanoPage({ params }: { params: Promise<{ id: string }> }) {
  await exigirAcesso("planos", "tudo");
  const { id } = await params;
  const p = await prisma.plan.findUnique({ where: { id } });
  if (!p) notFound();
  return (
    <>
      <Cabecalho titulo="Editar plano" subtitulo="Ajuste preço, teste grátis e recursos. A Stripe é atualizada ao salvar." />
      <FormPlano
        plano={{
          id: p.id,
          nome: p.nome,
          slug: p.slug,
          descricao: p.descricao ?? "",
          preco: centavosParaTexto(p.precoCentavos),
          intervalo: p.intervalo,
          trialDias: p.trialDias,
          fidelidadeMeses: p.fidelidadeMeses,
          recursos: recursosDoPlano(p.recursos).join("\n"),
          ativo: p.ativo,
          destaque: p.destaque,
        }}
      />
    </>
  );
}
