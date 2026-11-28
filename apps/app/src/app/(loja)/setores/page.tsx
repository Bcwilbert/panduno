import { exigirAcaoNaPagina } from "@/lib/loja";
import { listarSetores, membrosDosSetores } from "@/lib/loja/setores";
import { pode } from "@/lib/permissoes";
import { FUNDOS_SETOR, indice, primeiroNome } from "@/lib/visual";
import { Avatar } from "@/components/avatar";
import { ChipsCriar } from "@/components/chips-criar";
import { DialogoComBotao } from "@/components/dialogo";
import { FormAcao } from "@/components/form-acao";
import { IconeDoSetor, IconeLapis, IconeMais } from "@/components/icones";
import { criar, criarRapido, renomear } from "./actions";

export const metadata = { title: "Setores" };

const SUGESTOES = ["Bar", "Estoque", "Delivery", "Limpeza"];
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const lista = (nomes: string[]) => (nomes.length <= 1 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`);

export default async function SetoresPage() {
  const ctx = await exigirAcaoNaPagina("setores.ver");
  const setores = await listarSetores(ctx);
  const ativos = setores.filter((s) => s.ativo);
  const membros = await membrosDosSetores(ctx, ativos.map((s) => s.id));
  const podeCriar = pode(ctx.ator, "setores.criar");
  const existentes = new Set(setores.map((s) => semAcento(s.nome)));
  const faltantes = SUGESTOES.filter((n) => !existentes.has(semAcento(n)));

  const novoSetor = podeCriar && (
    <DialogoComBotao rotuloBotao="Novo setor" titulo="Novo setor" icone={<IconeMais />} className="btn-cta w-full lg:h-[52px] lg:w-auto lg:pl-[18px] lg:pr-[22px] lg:text-base">
      <FormAcao acao={criar} rotulo="Criar setor">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="setor-nome" className="rotulo">Nome do setor</label>
          <input id="setor-nome" name="nome" required minLength={2} maxLength={40} placeholder="Ex.: Cozinha" autoFocus className="campo" />
        </div>
      </FormAcao>
    </DialogoComBotao>
  );

  return (
    <>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-6">
        <div className="flex flex-col gap-0.5">
          <h1 className="titulo-pagina">Setores</h1>
          <p className="text-suave">Cada setor reúne uma equipe e as rotinas dela.</p>
        </div>
        {novoSetor}
      </div>

      {ativos.length === 0 && <p className="cartao text-[15px]">Nenhum setor ainda.{podeCriar && " Toque em “Novo setor” para criar o primeiro."}</p>}
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-3 lg:gap-5">
        {ativos.map((s) => {
          const gente = membros.get(s.id) ?? [];
          const i = indice(s.nome, FUNDOS_SETOR.length);
          const editar = pode(ctx.ator, "setores.configurar", { setorId: s.id });
          const formRenomear = (
            <FormAcao acao={renomear.bind(null, s.id)} rotulo="Salvar nome" limpar={false}>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`renomear-${s.id}`} className="rotulo">Novo nome</label>
                <input id={`renomear-${s.id}`} name="nome" defaultValue={s.nome} required minLength={2} maxLength={40} className="campo" />
              </div>
            </FormAcao>
          );
          return (
            <article key={s.id}>
              {/* Celular: cartão em linha */}
              <div className="flex items-center gap-3.5 rounded-[20px] border-2 border-borda bg-white py-4 pl-4 pr-2 lg:hidden">
                <span className={`flex h-[52px] w-[52px] flex-none items-center justify-center rounded-2xl ${FUNDOS_SETOR[i]}`}><IconeDoSetor nome={s.nome} /></span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <h2 className="truncate text-[21px] leading-[1.15]">{s.nome}</h2>
                  <p className="text-sm text-suave">
                    {s._count.membros} {s._count.membros === 1 ? "pessoa" : "pessoas"} · {s._count.equipamentos} {s._count.equipamentos === 1 ? "equipamento" : "equipamentos"}
                  </p>
                </div>
                <PilhaAvatares gente={gente} max={2} />
                {editar ? (
                  <DialogoComBotao rotuloBotao="" rotuloAria={`Renomear o setor ${s.nome}`} titulo={`Renomear ${s.nome}`} icone={<IconeLapis />} className="flex h-11 w-11 flex-none items-center justify-center rounded-xl text-suave hover:bg-linha/60">
                    {formRenomear}
                  </DialogoComBotao>
                ) : (
                  <span className="w-2 flex-none" />
                )}
              </div>
              {/* Computador: cartão em grade */}
              <div className="hidden h-full flex-col rounded-3xl border-2 border-borda bg-white px-5 pb-2.5 pt-5 lg:flex">
                <div className="flex items-center justify-between gap-3">
                  <span className={`flex h-14 w-14 flex-none items-center justify-center rounded-2xl ${FUNDOS_SETOR[i]}`}><IconeDoSetor nome={s.nome} /></span>
                  <PilhaAvatares gente={gente} max={3} tamanho={36} />
                </div>
                <h2 className="mb-2.5 mt-3.5 text-2xl leading-[1.15]">{s.nome}</h2>
                <Linha rotulo="Pessoas" valor={gente.length ? lista(gente.slice(0, 3).map((g) => primeiroNome(g.nome))) + (gente.length > 3 ? ` +${gente.length - 3}` : "") : "Ninguém ainda"} fraco={gente.length === 0} />
                <Linha rotulo="Equipamentos" valor={s._count.equipamentos ? String(s._count.equipamentos) : "Nenhum ainda"} fraco={s._count.equipamentos === 0} tabular />
                {editar && (
                  <DialogoComBotao rotuloBotao="Renomear setor" rotuloAria={`Renomear o setor ${s.nome}`} titulo={`Renomear ${s.nome}`} icone={<IconeLapis tamanho={20} />} className="mt-auto flex min-h-12 w-full items-center gap-2 border-t-2 border-linha font-semibold">
                    {formRenomear}
                  </DialogoComBotao>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {podeCriar && faltantes.length > 0 && (
        <section className="flex flex-col gap-3 rounded-[20px] border-2 border-dashed border-tracejado p-4 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-5 lg:px-5">
          <h2 className="font-sans text-base font-semibold">Sua loja tem outros setores? Crie com um clique:</h2>
          <ChipsCriar nomes={faltantes} acao={criarRapido} />
        </section>
      )}
    </>
  );
}

function Linha({ rotulo, valor, fraco, tabular }: { rotulo: string; valor: string; fraco?: boolean; tabular?: boolean }) {
  return (
    <div className="flex min-h-[42px] items-center justify-between gap-3 border-t-2 border-linha">
      <span className="text-suave">{rotulo}</span>
      <span className={`text-right font-semibold ${fraco ? "text-suave" : ""} ${tabular ? "tabular-nums" : ""}`}>{valor}</span>
    </div>
  );
}

function PilhaAvatares({ gente, max, tamanho = 32 }: { gente: { identityId: string; nome: string }[]; max: number; tamanho?: number }) {
  if (gente.length === 0) return null;
  const caben = gente.length > max ? max - 1 : max;
  const mostrar = gente.slice(0, caben);
  const resto = gente.length - mostrar.length;
  return (
    <span aria-hidden="true" className="flex flex-none">
      {mostrar.map((g, k) => (
        <Avatar key={g.identityId} nome={g.nome} tamanho={tamanho} className={`border-2 border-white ${k > 0 ? "-ml-2.5" : ""}`} />
      ))}
      {resto > 0 && (
        <span className="-ml-2.5 flex flex-none items-center justify-center rounded-full border-2 border-white bg-salvia-claro text-xs font-bold" style={{ width: tamanho, height: tamanho }}>+{resto}</span>
      )}
    </span>
  );
}

