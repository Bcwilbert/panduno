import { exigirAcaoNaPagina } from "@/lib/loja";
import { listarSetores } from "@/lib/loja/setores";
import { pode } from "@/lib/permissoes";
import { FormAcao } from "@/components/form-acao";
import { criar, renomear } from "./actions";

export const metadata = { title: "Setores" };

export default async function SetoresPage() {
  const ctx = await exigirAcaoNaPagina("setores.ver");
  const setores = await listarSetores(ctx);
  return (
    <>
      <div>
        <h1 className="text-[28px]">Setores</h1>
        <p className="text-[15px] text-suave">Cada setor reúne uma equipe e as rotinas dela.</p>
      </div>
      {pode(ctx.ator, "setores.criar") && (
        <section className="cartao max-w-xl">
          <h2 className="mb-3 text-xl">Novo setor</h2>
          <FormAcao acao={criar} rotulo="Criar setor" sucesso="Setor criado.">
            <label className="block text-sm font-semibold">
              Nome do setor
              <input name="nome" required minLength={2} maxLength={40} placeholder="Ex.: Cozinha" className="campo mt-1 font-normal" />
            </label>
          </FormAcao>
        </section>
      )}
      <section className="grid max-w-3xl gap-3">
        {setores.length === 0 && <p className="cartao text-[15px]">Nenhum setor ainda. Crie o primeiro acima.</p>}
        {setores.map((s) => (
          <article key={s.id} className="cartao !p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl">{s.nome}</h2>
              <span className="text-sm text-suave">{s._count.membros} {s._count.membros === 1 ? "pessoa" : "pessoas"} · {s._count.equipamentos} {s._count.equipamentos === 1 ? "equipamento" : "equipamentos"}</span>
            </div>
            {pode(ctx.ator, "setores.configurar", { setorId: s.id }) && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-semibold underline">Renomear</summary>
                <FormAcao acao={renomear.bind(null, s.id)} rotulo="Salvar nome" sucesso="Nome salvo." limpar={false} className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end" secundario>
                  <input name="nome" defaultValue={s.nome} required minLength={2} maxLength={40} aria-label="Novo nome" className="campo" />
                </FormAcao>
              </details>
            )}
          </article>
        ))}
      </section>
    </>
  );
}
