import { exigirAcaoNaPagina } from "@/lib/loja";
import { CATEGORIAS_EQUIPAMENTO, listarEquipamentos } from "@/lib/loja/equipamentos";
import { listarSetores } from "@/lib/loja/setores";
import { pode } from "@/lib/permissoes";
import { indice } from "@/lib/visual";
import { DialogoComBotao } from "@/components/dialogo";
import { FormAcao } from "@/components/form-acao";
import { IconeChama, IconeEquipamentos, IconeMais, IconeSetaDireita } from "@/components/icones";
import { BotaoNovoEquipamento, ProvedorNovoEquipamento } from "@/components/novo-equipamento";
import { alternarNoDialogo, criar } from "./actions";

export const metadata = { title: "Equipamentos" };

const ATALHOS = [
  { nome: "Forno", categoria: "Forno" },
  { nome: "Coifa", categoria: "Outro" },
  { nome: "Micro-ondas", categoria: "Outro" },
  { nome: "Máquina de café", categoria: "Outro" },
];
const FUNDO = ["bg-mel-claro", "bg-salvia-claro", "bg-rosa"] as const;
const AQUECE = new Set(["Forno", "Fogão", "Chapa", "Fritadeira"]);
const contagem = (n: number) => (n === 0 ? "Nenhum ainda" : `${n} ${n === 1 ? "equipamento" : "equipamentos"}`);

export default async function EquipamentosPage() {
  const ctx = await exigirAcaoNaPagina("equipamentos.ver");
  const [equipamentos, setores] = await Promise.all([listarEquipamentos(ctx), listarSetores(ctx)]);
  const ativos = setores.filter((s) => s.ativo);
  const setoresQuePodeUsar = ativos.filter((s) => pode(ctx.ator, "equipamentos.gerir", { setorId: s.id }));
  const semSetorPermitido = ctx.papel === "TITULAR";
  const podeCriar = setoresQuePodeUsar.length > 0 || semSetorPermitido;

  const grupos: { id: string | null; nome: string; indice: number; itens: typeof equipamentos }[] = ativos.map((s) => ({
    id: s.id,
    nome: s.nome,
    indice: indice(s.nome, FUNDO.length),
    itens: equipamentos.filter((e) => e.sectorId === s.id),
  }));
  const soltos = equipamentos.filter((e) => !e.sectorId || !ativos.some((s) => s.id === e.sectorId));
  if (soltos.length > 0) grupos.push({ id: null, nome: "Sem setor", indice: indice("Sem setor", FUNDO.length), itens: soltos });

  const adicionar = (g: { id: string | null; nome: string }, className: string, children: React.ReactNode) =>
    g.id && pode(ctx.ator, "equipamentos.gerir", { setorId: g.id }) ? (
      <BotaoNovoEquipamento sugestao={{ setorId: g.id }} className={className}>{children}</BotaoNovoEquipamento>
    ) : null;

  return (
    <ProvedorNovoEquipamento
      acao={criar}
      categorias={CATEGORIAS_EQUIPAMENTO}
      setores={setoresQuePodeUsar.map((s) => ({ id: s.id, nome: s.nome }))}
      semSetorPermitido={semSetorPermitido}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-6">
        <div className="flex flex-col gap-0.5">
          <h1 className="titulo-pagina">Equipamentos</h1>
          <p className="text-suave">O que entra nas conferências do turno.</p>
        </div>
        {podeCriar && (
          <BotaoNovoEquipamento className="btn-cta w-full lg:h-[52px] lg:w-auto lg:pl-[18px] lg:pr-[22px] lg:text-base">
            <IconeMais />Novo equipamento
          </BotaoNovoEquipamento>
        )}
      </div>

      {grupos.length === 0 && <p className="cartao text-[15px]">Nenhum setor ainda. Crie um setor para organizar os equipamentos.</p>}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-3 lg:items-start lg:gap-5">
        {grupos.map((g) => {
          const qtd = g.itens.filter((e) => e.ativo).length;
          return (
            <section key={g.id ?? "sem-setor"} className="flex flex-col gap-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-[21px] max-lg:font-sans max-lg:text-sm max-lg:text-suave">{g.nome}<span className="lg:hidden"> · {contagem(qtd).toLowerCase()}</span></h2>
                <span className="hidden text-sm text-suave lg:inline">{contagem(qtd)}</span>
              </div>
              {g.itens.length === 0 ? (
                <div className="flex flex-col items-start gap-3 rounded-[20px] border-2 border-dashed border-tracejado px-[18px] py-5">
                  <p className="text-suave">O setor {g.nome} ainda não tem equipamento. Se tiver algo para conferir no turno, cadastre aqui.</p>
                  {adicionar(g, "btn-sec !h-11 !px-3.5 !text-[15px]", <><IconeMais tamanho={18} />Adicionar na {g.nome}</>)}
                </div>
              ) : (
                <div className="flex flex-col rounded-[20px] border-2 border-borda bg-white pl-3.5 pr-2">
                  {g.itens.map((e) => {
                    const gerir = pode(ctx.ator, "equipamentos.gerir", e.sectorId ? { setorId: e.sectorId } : undefined);
                    return (
                      <DialogoComBotao
                        key={e.id}
                        titulo={e.nome}
                        className={`flex min-h-[62px] w-full items-center gap-3.5 border-b-2 border-linha text-left last:border-b-0 ${e.ativo ? "" : "opacity-60"}`}
                        rotuloBotao={
                          <>
                            <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-xl ${FUNDO[g.indice % FUNDO.length]}`}>
                              {AQUECE.has(e.categoria) ? <IconeChama /> : <IconeEquipamentos />}
                            </span>
                            <span className="min-w-0 flex-1 truncate font-semibold">{e.nome}{!e.ativo && <span className="pill pill-bege ml-2">Desativado</span>}</span>
                            <IconeSetaDireita className="mr-1.5 text-suave" />
                          </>
                        }
                      >
                        <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[15px]">
                          <dt className="text-suave">Categoria</dt><dd className="font-semibold">{e.categoria}</dd>
                          <dt className="text-suave">Setor</dt><dd className="font-semibold">{e.sector?.nome ?? "Sem setor"}</dd>
                          <dt className="text-suave">Situação</dt><dd><span className={`pill ${e.ativo ? "pill-verde" : "pill-bege"}`}>{e.ativo ? "Ativo" : "Desativado"}</span></dd>
                        </dl>
                        {gerir ? (
                          <FormAcao acao={alternarNoDialogo.bind(null, e.id)} rotulo={e.ativo ? "Desativar equipamento" : "Reativar equipamento"} secundario className="space-y-2" limpar={false}>
                            <p className="text-sm text-suave">{e.ativo ? "Desativar tira o equipamento das conferências, mas guarda o histórico." : "Reativar volta a incluir o equipamento nas conferências."}</p>
                          </FormAcao>
                        ) : (
                          <p className="text-sm text-suave">Só quem cuida do setor pode mudar este equipamento.</p>
                        )}
                      </DialogoComBotao>
                    );
                  })}
                  {adicionar(
                    g,
                    "hidden min-h-[54px] items-center gap-2.5 text-[15px] font-semibold lg:flex",
                    <>
                      <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl border-2 border-dashed border-campo"><IconeMais tamanho={20} /></span>
                      Adicionar na {g.nome}
                    </>,
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {podeCriar && (
        <section className="flex flex-col gap-3 rounded-[20px] border-2 border-dashed border-tracejado p-4 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-5 lg:px-5">
          <h2 className="font-sans text-base font-semibold">Faltou algum? Cadastre com um clique:</h2>
          <div className="flex flex-wrap gap-2">
            {ATALHOS.map((a) => (
              <BotaoNovoEquipamento key={a.nome} sugestao={{ nome: a.nome, categoria: a.categoria }} className="chip">
                <IconeMais tamanho={16} traco={2.8} />{a.nome}
              </BotaoNovoEquipamento>
            ))}
          </div>
        </section>
      )}
    </ProvedorNovoEquipamento>
  );
}
