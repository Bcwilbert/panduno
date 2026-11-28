import { exigirLoja } from "@/lib/loja";
import { lojasDaPessoa } from "@/lib/contexto";
import { CascaLoja } from "@/components/casca-loja";

export const dynamic = "force-dynamic";

export default async function LojaLayout({ children }: { children: React.ReactNode }) {
  const ctx = await exigirLoja();
  const varias = (await lojasDaPessoa(ctx.ator.identityId)).length > 1;
  return <CascaLoja ctx={ctx} varias={varias}>{children}</CascaLoja>;
}
