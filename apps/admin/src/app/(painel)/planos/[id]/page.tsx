import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { exigirGestor } from "@/lib/sessao";
import { centavosParaTexto, recursosDoPlano } from "@/lib/planos";
import { FormPlano } from "../form";

export const metadata = { title: "Editar plano" };

export default async function EditarPlanoPage({ params }: { params: Promise<{ id: string }> }) {
  await exigirGestor();
  const { id } = await params;
  const p = await prisma.plan.findUnique({ where: { id } });
  if (!p) notFound();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl">Editar plano</h1>
      <FormPlano
        plano={{
          id: p.id,
          nome: p.nome,
          slug: p.slug,
          descricao: p.descricao ?? "",
          preco: centavosParaTexto(p.precoCentavos),
          intervalo: p.intervalo,
          trialDias: p.trialDias,
          recursos: recursosDoPlano(p.recursos).join("\n"),
          ativo: p.ativo,
          destaque: p.destaque,
        }}
      />
    </div>
  );
}
