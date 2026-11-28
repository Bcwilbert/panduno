import { exigirAcaoNaPagina } from "@/lib/loja";
import { listarConvitesAbertos, listarPessoas } from "@/lib/loja/pessoas";
import { listarSetores } from "@/lib/loja/setores";
import { ROTULO_PAPEL } from "@/lib/permissoes";
import { ETIQUETAS_SETOR, haQuantoTempo, indice } from "@/lib/visual";
import { Avatar } from "@/components/avatar";
import { DialogoComBotao } from "@/components/dialogo";
import { FormAcao } from "@/components/form-acao";
import { IconeLapis, IconeMais } from "@/components/icones";
import { atualizar, convidarPessoa, remover, reenviar } from "./actions";

export const metadata = { title: "Pessoas" };

type Etiqueta = { texto: string; classe: string };
type Linha = {
  chave: string;
  nome: string;
  email: string;
  eu: boolean;
  etiquetas: Etiqueta[];
  convite?: { id: string; quando: string };
  editar?: { identityId: string; setorIds: string[]; revisor: boolean };
};

const etiquetaSetor = (nome: string): Etiqueta => ({ texto: nome, classe: ETIQUETAS_SETOR[indice(nome, ETIQUETAS_SETOR.length)] });
const pillClasse = "inline-flex items-center rounded-full px-3 py-[3px] text-[13px] font-semibold whitespace-nowrap";

export default async function PessoasPage() {
  const ctx = await exigirAcaoNaPagina("pessoas.ver");
  const [pessoas, convites, setoresTodos] = await Promise.all([listarPessoas(ctx), listarConvitesAbertos(ctx), listarSetores(ctx)]);
  const setores = setoresTodos.filter((s) => s.ativo);
  const titular = ctx.papel === "TITULAR";
  const nomeDoSetor = new Map(setoresTodos.map((s) => [s.id, s.nome]));

  const checks = (prefixo: string, marcados: string[] = []) => (
    <fieldset className="space-y-1">
      <legend className="rotulo">Setores</legend>
      {setores.length === 0 && <p className="text-sm text-suave">Crie um setor primeiro.</p>}
      <div className="flex flex-wrap gap-x-5 gap-y-0.5">
        {setores.map((s) => (
          <label key={s.id} htmlFor={`${prefixo}-${s.id}`} className="flex min-h-11 items-center gap-2 text-[15px]">
            <input id={`${prefixo}-${s.id}`} type="checkbox" name="setores" value={s.id} defaultChecked={marcados.includes(s.id)} className="h-5 w-5 accent-espresso" />
            {s.nome}
          </label>
        ))}
      </div>
    </fieldset>
  );

  const linhas: Linha[] = [
    ...pessoas.map((p): Linha => {
      const eu = p.identityId === ctx.ator.identityId;
      const editavel = !eu && p.papel !== "TITULAR" && (titular || (ctx.papel === "GERENTE" && p.papel === "COLABORADOR"));
      const etiquetas: Etiqueta[] = [];
      if (p.papel === "TITULAR") etiquetas.push({ texto: ROTULO_PAPEL.TITULAR, classe: "bg-espresso text-marfim" });
      if (p.papel === "GERENTE") etiquetas.push({ texto: ROTULO_PAPEL.GERENTE, classe: "bg-linha text-espresso" });
      for (const s of p.setores) etiquetas.push(etiquetaSetor(s.nome));
      if (p.revisor) etiquetas.push({ texto: "Revisor", classe: "bg-mel-claro text-mel-escuro" });
      if (etiquetas.length === 0) etiquetas.push({ texto: "Sem setor", classe: "bg-linha text-suave" });
      return {
        chave: p.identityId,
        nome: p.nome,
        email: p.email,
        eu,
        etiquetas,
        editar: editavel ? { identityId: p.identityId, setorIds: p.setores.map((s) => s.id), revisor: p.revisor } : undefined,
      };
    }),
    ...convites.map((c): Linha => ({
      chave: `convite-${c.id}`,
      nome: c.nome,
      email: c.email,
      eu: false,
      etiquetas: [
        ...(c.papel === "GERENTE" ? [{ texto: ROTULO_PAPEL.GERENTE, classe: "bg-linha text-espresso" }] : []),
        ...c.setorIds.map((id) => nomeDoSetor.get(id)).filter((n): n is string => !!n).map(etiquetaSetor),
      ],
      convite: { id: c.id, quando: haQuantoTempo(c.createdAt) },
    })),
  ];

  const botaoConvidar = (
    <DialogoComBotao rotuloBotao="Convidar pessoa" titulo="Convidar pessoa" icone={<IconeMais />} className="btn-cta w-full lg:h-[52px] lg:w-auto lg:pl-[18px] lg:pr-[22px] lg:text-base">
      <FormAcao acao={convidarPessoa} rotulo="Criar convite">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="convite-pessoa-nome" className="rotulo">Nome</label>
          <input id="convite-pessoa-nome" name="nome" required minLength={2} autoComplete="off" className="campo" />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="convite-pessoa-email" className="rotulo">E-mail</label>
          <input id="convite-pessoa-email" name="email" type="email" required autoComplete="off" className="campo" />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="convite-pessoa-papel" className="rotulo">Papel</label>
          <select id="convite-pessoa-papel" name="papel" className="campo" defaultValue="COLABORADOR">
            <option value="COLABORADOR">Colaborador</option>
            {titular && <option value="GERENTE">Gerente</option>}
          </select>
        </div>
        {checks("convidar")}
        {(titular || ctx.ator.revisor) && (
          <label className="flex min-h-11 items-center gap-2 text-[15px]">
            <input type="checkbox" name="revisor" className="h-5 w-5 accent-espresso" /> Pode revisar e conferir correções
          </label>
        )}
      </FormAcao>
    </DialogoComBotao>
  );

  const editar = (l: Linha, comoBotao: "icone" | "texto") => {
    if (!l.editar) return null;
    const e = l.editar;
    return (
      <DialogoComBotao
        rotuloBotao={comoBotao === "texto" ? "Editar" : ""}
        rotuloAria={`Editar ${l.nome}`}
        titulo={`Editar ${l.nome}`}
        icone={<IconeLapis tamanho={comoBotao === "texto" ? 20 : 22} />}
        className={comoBotao === "texto" ? "btn-leve" : "flex h-11 w-11 flex-none items-center justify-center rounded-xl text-suave hover:bg-linha/60"}
      >
        <div className="space-y-4">
          <FormAcao acao={atualizar.bind(null, e.identityId)} rotulo="Salvar acesso" limpar={false}>
            {checks(`editar-${e.identityId}`, e.setorIds)}
            {(titular || ctx.ator.revisor) && (
              <>
                <input type="hidden" name="revisor_presente" value="1" />
                <label className="flex min-h-11 items-center gap-2 text-[15px]">
                  <input type="checkbox" name="revisor" defaultChecked={e.revisor} className="h-5 w-5 accent-espresso" /> Pode revisar e conferir correções
                </label>
              </>
            )}
          </FormAcao>
          <form action={remover.bind(null, e.identityId)} className="border-t-2 border-linha pt-3">
            <button className="min-h-11 font-semibold text-alerta underline underline-offset-4">Remover da loja</button>
          </form>
        </div>
      </DialogoComBotao>
    );
  };

  const reenviarConvite = (l: Linha) =>
    l.convite && (
      <DialogoComBotao rotuloBotao="Reenviar convite" titulo={`Novo link para ${l.nome}`} className="link-texto text-[15px]">
        <p className="mb-4 text-[15px] text-suave">O link anterior deixa de valer. Envie o novo à pessoa: ainda não há envio por e-mail.</p>
        <FormAcao acao={reenviar.bind(null, l.convite.id)} rotulo="Gerar novo link" limpar={false}>{null}</FormAcao>
      </DialogoComBotao>
    );

  const tags = (l: Linha) => l.etiquetas.map((t) => <span key={t.texto} className={`${pillClasse} ${t.classe}`}>{t.texto}</span>);

  return (
    <>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-6">
        <div className="flex flex-col gap-0.5">
          <h1 className="titulo-pagina">Pessoas</h1>
          <p className="text-suave">Convide a equipe e escolha em quais setores cada pessoa trabalha.</p>
        </div>
        {ctx.ator.papel !== "COLABORADOR" && botaoConvidar}
      </div>

      <div className="flex flex-wrap gap-2">
        <span className="rounded-full bg-linha px-3.5 py-[5px] text-sm font-semibold">{pessoas.length} {pessoas.length === 1 ? "pessoa" : "pessoas"}</span>
        {convites.length > 0 && <span className="rounded-full bg-mel-claro px-3.5 py-[5px] text-sm font-semibold text-mel-escuro">{convites.length} {convites.length === 1 ? "convite esperando" : "convites esperando"}</span>}
      </div>

      {/* Celular: cartões */}
      <div className="flex flex-col gap-3 lg:hidden">
        {linhas.map((l) => (
          <article key={l.chave} className={`rounded-[20px] border-2 bg-white py-3.5 pl-4 pr-2 ${l.convite ? "border-dashed border-tracejado" : "border-borda"}`}>
            <div className="flex items-center gap-3.5">
              <Avatar nome={l.nome} tamanho={48} cor={l.convite ? "bg-linha" : undefined} />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="truncate text-[17px] font-bold leading-tight">{l.nome}{l.eu && <span className="font-medium text-suave"> · você</span>}</span>
                <div className="flex flex-wrap gap-1.5">{tags(l)}</div>
              </div>
              {l.editar ? editar(l, "icone") : <span className="w-11 flex-none" />}
            </div>
            {l.convite && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 border-t-2 border-linha pr-2 pt-2.5">
                <span className="text-sm text-suave">Convite enviado {l.convite.quando}. Ainda não entrou.</span>
                {reenviarConvite(l)}
              </div>
            )}
          </article>
        ))}
      </div>

      {/* Computador: tabela */}
      <div role="table" aria-label="Pessoas da loja" className="hidden flex-col rounded-[20px] border-2 border-borda bg-white px-5 py-1 lg:flex">
        <div role="row" className="grid min-h-12 grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1.5fr)_250px] items-center gap-4 border-b-2 border-linha text-sm font-semibold text-suave">
          <span role="columnheader">Pessoa</span>
          <span role="columnheader">Setores</span>
          <span role="columnheader">Situação</span>
          <span role="columnheader" className="text-right">Ações</span>
        </div>
        {linhas.map((l) => (
          <div key={l.chave} role="row" className="grid min-h-[76px] grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1.5fr)_250px] items-center gap-4 border-b-2 border-linha py-2 last:border-b-0">
            <div role="cell" className="flex min-w-0 items-center gap-3.5">
              <Avatar nome={l.nome} tamanho={44} cor={l.convite ? "bg-linha border-2 border-dashed border-campo" : undefined} />
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-[17px] font-bold leading-tight">{l.nome}{l.eu && <span className="font-medium text-suave"> · você</span>}</span>
                <span className="truncate text-sm text-suave">{l.email}</span>
              </span>
            </div>
            <div role="cell" className="flex flex-wrap gap-1.5">{tags(l)}</div>
            <div role="cell">
              {l.convite ? (
                <span className="flex flex-col items-start gap-0.5">
                  <span className="rounded-full bg-mel-claro px-3 py-0.5 text-sm font-semibold text-mel-escuro">Ainda não entrou</span>
                  <span className="text-sm text-suave">Convite enviado {l.convite.quando}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-2 text-[15px] font-semibold text-salvia-escuro">
                  <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-folha" />Ativa
                </span>
              )}
            </div>
            <div role="cell" className="flex items-center justify-end gap-4">
              {reenviarConvite(l)}
              {editar(l, "texto")}
            </div>
          </div>
        ))}
      </div>

      <p className="text-sm text-suave">Quem recebe o convite cria a própria senha e vê só os setores em que trabalha.</p>
    </>
  );
}
