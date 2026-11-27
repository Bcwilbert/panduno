"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { exigirPermissao } from "@/lib/sessao";
import { reaisParaCentavos, slugificar, sincronizarPlano } from "@/lib/planos";

export type EstadoPlano = { ok?: boolean; erro?: string; aviso?: string; id?: string };

const schema = z.object({
  nome: z.string().trim().min(2, "Informe o nome do plano.").max(80),
  slug: z.string().trim().max(60),
  descricao: z.string().trim().max(300),
  preco: z.string().max(20),
  intervalo: z.enum(["MONTH", "YEAR"]),
  trialDias: z.coerce.number().int("Dias de teste precisa ser um número inteiro.").min(0).max(365),
  fidelidadeMeses: z.coerce.number().int("Fidelidade precisa ser um número inteiro de meses.").min(0).max(36),
  recursos: z.string().max(2000),
});

export async function salvarPlano(id: string | null, _: EstadoPlano, form: FormData): Promise<EstadoPlano> {
  await exigirPermissao("planos");
  const r = schema.safeParse(Object.fromEntries(form));
  if (!r.success) return { erro: r.error.issues[0].message };
  const d = r.data;

  const precoCentavos = reaisParaCentavos(d.preco);
  if (!precoCentavos) return { erro: "Informe um preço válido, por exemplo 97,00." };
  if (precoCentavos < 50) return { erro: "O valor mínimo da Stripe em reais é R$ 0,50." };
  const slug = slugificar(d.slug || d.nome);
  if (!slug) return { erro: "Não foi possível gerar o endereço (slug) do plano." };

  const repetido = await prisma.plan.findFirst({ where: { slug, NOT: id ? { id } : undefined }, select: { id: true } });
  if (repetido) return { erro: "Já existe um plano com este slug." };

  const dados = {
    nome: d.nome,
    slug,
    descricao: d.descricao || null,
    precoCentavos,
    intervalo: d.intervalo,
    trialDias: d.trialDias,
    fidelidadeMeses: d.fidelidadeMeses,
    recursos: d.recursos.split("\n").map((l) => l.trim()).filter(Boolean),
    ativo: form.get("ativo") === "on",
    destaque: form.get("destaque") === "on",
  };

  const plano = id
    ? await prisma.plan.update({ where: { id }, data: dados })
    : await prisma.plan.create({ data: dados });
  // Só um plano em destaque por vez.
  if (plano.destaque) await prisma.plan.updateMany({ where: { destaque: true, NOT: { id: plano.id } }, data: { destaque: false } });

  const sync = await sincronizarPlano(plano.id);
  revalidatePath("/planos");
  revalidatePath("/assinar");
  if (!sync.ok) {
    return { ok: true, id: plano.id, aviso: `Plano salvo, mas não sincronizou com a Stripe: ${sync.erro}` };
  }
  return { ok: true, id: plano.id };
}

export async function ressincronizar(id: string) {
  await exigirPermissao("planos");
  const r = await sincronizarPlano(id);
  revalidatePath("/planos");
  return r;
}
