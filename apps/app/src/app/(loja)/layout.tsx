import { exigirLoja } from "@/lib/loja";
import { lojasDaPessoa } from "@/lib/contexto";
import { CascaLoja } from "@/components/casca-loja";
import { contagensMenu } from "@/lib/loja/hoje";

export const dynamic = "force-dynamic";

export default async function LojaLayout({ children }: { children: React.ReactNode }) {
  const ctx = await exigirLoja();
  const varias = (await lojasDaPessoa(ctx.ator.identityId)).length > 1;
  const c = await contagensMenu(ctx);
  return <CascaLoja ctx={ctx} varias={varias} contadores={{ revisao: c.revisao, planos: c.planos }}>{children}</CascaLoja>;
}
