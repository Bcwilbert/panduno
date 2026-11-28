import { exigirAcaoNaPagina } from "@/lib/loja";
import { listarConvitesAbertos, listarPessoas } from "@/lib/loja/pessoas";
import { listarSetores } from "@/lib/loja/setores";
import { ROTULO_PAPEL } from "@/lib/permissoes";
import { FormAcao } from "@/components/form-acao";
import { Avatar } from "@/components/avatar";
import { atualizar, convidarPessoa, remover, reenviar } from "./actions";

export const metadata = { title: "Pessoas" };

const diaMes = (d: Date) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }).format(d);

export default async function PessoasPage() {
  const ctx = await exigirAcaoNaPagina("pessoas.ver");
  const [pessoas, convites, setoresTodos] = await Promise.all([listarPessoas(ctx), listarConvitesAbertos(ctx), listarSetores(ctx)]);
  const setores = setoresTodos.filter((s) => s.ativo);
  const titular = ctx.papel === "TITULAR";
  const nomeDoSetor = new Map(setoresTodos.map((s) => [s.id, s.nome]));

  const checks = (marcados: string[] = []) => (
    <fieldset className="space-y-1">
      <legend className="text-sm font-semibold">Setores</legend>
      {setores.length === 0 && <p className="text-sm text-suave">Crie um setor primeiro.</p>}
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        {setores.map((s) => (
          <label key={s.id} className="flex min-h-9 items-center gap-2 text-[15px]">
            <input type="checkbox" name="setores" value={s.id} defaultChecked={marcados.includes(s.id)} className="h-5 w-5 accent-espresso" />
            {s.nome}
          </label>
        ))}
      </div>
    </fieldset>
  );

  return (
    <>
      <div>
        <h1 className="text-[28px]">Pessoas</h1>
        <p className="text-[15px] text-suave">Convide sua equipe e escolha em quais setores cada pessoa trabalha.</p>
      </div>

      <section className="cartao max-w-xl">
        <h2 className="mb-3 text-xl">Convidar alguém</h2>
        <FormAcao acao={convidarPessoa} rotulo="Criar convite">
          <label className="block text-sm font-semibold">
            Nome
            <input name="nome" required minLength={2} autoComplete="off" className="campo mt-1 font-normal" />
          </label>
          <label className="block text-sm font-semibold">
            E-mail
            <input name="email" type="email" required autoComplete="off" className="campo mt-1 font-normal" />
          </label>
          <label className="block text-sm font-semibold">
            Papel
            <select name="papel" className="campo mt-1 font-normal" defaultValue="COLABORADOR">
              <option value="COLABORADOR">Colaborador</option>
              {titular && <option value="GERENTE">Gerente</option>}
            </select>
          </label>
          {checks()}
          {(titular || ctx.ator.revisor) && (
            <label className="flex min-h-9 items-center gap-2 text-[15px]">
              <input type="checkbox" name="revisor" className="h-5 w-5 accent-espresso" /> Pode revisar e conferir correções
            </label>
          )}
        </FormAcao>
      </section>

      {convites.length > 0 && (
        <section className="max-w-3xl">
          <h2 className="mb-3 text-xl">Convites esperando resposta</h2>
          <div className="grid gap-3">
            {convites.map((c) => (
              <article key={c.id} className="cartao !p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">{c.nome} <span className="font-normal text-suave">· {c.email}</span></p>
                    <p className="text-sm text-suave">{ROTULO_PAPEL[c.papel]} · vale até {diaMes(c.expiraEm)} · {c.setorIds.map((id) => nomeDoSetor.get(id)).filter(Boolean).join(", ") || "sem setor"}</p>
                  </div>
                  <FormAcao acao={reenviar.bind(null, c.id)} rotulo="Gerar novo link" secundario className="space-y-2" limpar={false}>{null}</FormAcao>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="max-w-3xl">
        <h2 className="mb-3 text-xl">Quem já está na loja</h2>
        <div className="grid gap-3">
          {pessoas.map((p) => {
            const eu = p.identityId === ctx.ator.identityId;
            const editavel = !eu && p.papel !== "TITULAR" && (titular || (ctx.papel === "GERENTE" && p.papel === "COLABORADOR"));
            return (
              <article key={p.identityId} className="cartao !p-4">
                <div className="flex items-center gap-3">
                  <Avatar nome={p.nome} tamanho={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{p.nome}{eu && <span className="font-normal text-suave"> (você)</span>}</p>
                    <p className="truncate text-sm text-suave">{p.email}</p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1">
                    <span className="pill pill-neutro">{ROTULO_PAPEL[p.papel]}</span>
                    {p.revisor && <span className="pill pill-mel">Revisor</span>}
                  </div>
                </div>
                <p className="mt-2 text-sm text-suave">Setores: {p.setores.length ? p.setores.map((s) => s.nome).join(", ") : p.papel === "TITULAR" ? "todos" : "nenhum"}</p>
                {editavel && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm font-semibold underline">Mudar acesso</summary>
                    <FormAcao acao={atualizar.bind(null, p.identityId)} rotulo="Salvar acesso" sucesso="Acesso atualizado." limpar={false} className="mt-3 space-y-3" secundario>
                      {checks(p.setores.map((s) => s.id))}
                      {(titular || ctx.ator.revisor) && (
                        <>
                          <input type="hidden" name="revisor_presente" value="1" />
                          <label className="flex min-h-9 items-center gap-2 text-[15px]">
                            <input type="checkbox" name="revisor" defaultChecked={p.revisor} className="h-5 w-5 accent-espresso" /> Pode revisar e conferir correções
                          </label>
                        </>
                      )}
                    </FormAcao>
                    <form action={remover.bind(null, p.identityId)} className="mt-3">
                      <button className="text-sm font-semibold text-alerta underline">Remover da loja</button>
                    </form>
                  </details>
                )}
              </article>
            );
          })}
        </div>
      </section>
    </>
  );
}
