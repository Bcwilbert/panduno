import { exigirAcesso } from "@/lib/sessao";
import { fornecedorPorId, modeloDe } from "@/lib/ia/catalogo";
import { historicoIa, situacaoIa } from "@/lib/ia/config";
import { simuladoLigado } from "@/lib/ia/teste-conexao";
import { CAMPO_CHAVE, dolaresParaCampo, formatarDolares } from "@/lib/ia/regras";
import { microParaCentavos, resumoConsumo, type Faixa, type ResumoConsumo } from "@/lib/ia/consumo";
import { diaEHora, legendaDoTeste, momentoDoTeste } from "@/lib/ia/textos";
import { IconeAlerta, IconeCheck, IconeChave } from "@/components/icones";
import { PaginaIa, type DadosPagina } from "./controles";

export const metadata = { title: "Inteligência artificial" };
export const dynamic = "force-dynamic";

const LIMITE_HISTORICO = 10;

export default async function IaPage({ searchParams }: { searchParams: Promise<{ historico?: string }> }) {
  // Só o Dono: os outros perfis voltam ao Painel, e a ação do servidor recusa de novo.
  const eu = await exigirAcesso("ia", "tudo");
  const verTudo = (await searchParams).historico === "todo";
  const s = await situacaoIa(eu);
  const consumo = await resumoConsumo(eu);
  const historico = await historicoIa(eu, verTudo ? null : LIMITE_HISTORICO + 1);
  const temMais = !verTudo && historico.length > LIMITE_HISTORICO;
  const linhas = historico.slice(0, verTudo ? undefined : LIMITE_HISTORICO);

  const dados: DadosPagina = {
    cifraOk: s.cifraOk,
    chaveIlegivel: s.chaveIlegivel,
    simulado: simuladoLigado(),
    salvo: {
      ligada: s.ligada,
      fornecedor: s.fornecedor,
      fornecedorNome: fornecedorPorId(s.fornecedor)?.nome ?? null,
      modelo: s.modelo,
      modeloNome: modeloDe(s.fornecedor, s.modelo)?.nome ?? null,
      chaveFim: s.chaveFim,
      // Sugestão do piloto: US$ 1,00 por levantamento, enquanto o Dono não definir outro valor.
      tetoLevantamento: s.tetoLevantamentoCentavos === null && !s.fornecedor ? "1,00" : dolaresParaCampo(s.tetoLevantamentoCentavos),
      tetoMensal: dolaresParaCampo(s.tetoMensalCentavos),
    },
    lojas: s.lojasModelo.map((l) => ({
      tenantId: l.tenantId,
      nome: l.nome,
      desde: l.habilitadaDesde ? new Date(l.habilitadaDesde).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null,
    })),
    ultimoTeste: s.ultimoTeste
      ? {
          resultado: s.ultimoTeste.resultado,
          fornecedor: fornecedorPorId(s.ultimoTeste.fornecedor)?.nome ?? s.ultimoTeste.fornecedor ?? "",
          modelo: modeloDe(s.ultimoTeste.fornecedor, s.ultimoTeste.modelo)?.nome ?? s.ultimoTeste.modelo ?? "",
          quando: momentoDoTeste(s.ultimoTeste.em),
          legenda: legendaDoTeste(s.ultimoTeste.em),
          por: s.ultimoTeste.por ?? "",
        }
      : null,
  };

  return (
    <div className="mt-6">
      <PaginaIa dados={dados} />

      <Consumo c={consumo} />

      <section className="bb-conteudo mt-6" aria-labelledby="t-hist">
        <div className="bb-cartao">
          <div className="bb-sec-cab">
            <h2 className="bb-titulo-sec" id="t-hist">Histórico de mudanças</h2>
            <p>Quem mudou o quê e quando. A chave nunca aparece: só &ldquo;chave substituída&rdquo;.</p>
          </div>
          {linhas.length === 0 ? (
            <p className="bb-apoio">Nenhuma mudança ainda.</p>
          ) : (
            <>
              <table className="bb-tabela">
                <thead>
                  <tr><th scope="col">Quando</th><th scope="col">Quem</th><th scope="col">O que mudou</th><th scope="col">Antes</th><th scope="col">Depois</th></tr>
                </thead>
                <tbody>
                  {linhas.map((m) => (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap">{diaEHora(m.criadoEm)}</td>
                      <td>{m.autorNome}</td>
                      <td>{m.campo}</td>
                      {m.campo === CAMPO_CHAVE ? (
                        <td colSpan={2}><SeloChave /></td>
                      ) : (
                        <>
                          <td>{m.antes ?? "—"}</td>
                          <td>{m.depois ?? "—"}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              <ul className="bb-lista-cel">
                {linhas.map((m) => (
                  <li key={m.id} className="bb-item-cel">
                    <span className="bb-legenda">{diaEHora(m.criadoEm)} · {m.autorNome}</span>
                    <span className="font-semibold">{m.campo}</span>
                    {m.campo === CAMPO_CHAVE ? <SeloChave /> : <span>{m.antes ?? "—"} → {m.depois ?? "—"}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {temMais && (
            <a href="/configuracoes/ia?historico=todo#t-hist" className="bb-btn bb-btn-terciario mt-2">Ver mudanças anteriores</a>
          )}
        </div>
      </section>
    </div>
  );
}

function SeloChave() {
  return (
    <span className="bb-selo bb-selo-neutro">
      <IconeChave />
      Chave substituída
    </span>
  );
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const dolares = (micro: bigint) => formatarDolares(microParaCentavos(micro));

const SELO: Record<Faixa, { classe: string; texto: string }> = {
  dentro: { classe: "bb-selo-feito", texto: "Dentro do teto" },
  perto: { classe: "bb-selo-pendente", texto: "Perto do teto" },
  atingido: { classe: "bb-selo-erro", texto: "Teto atingido" },
  sem_teto: { classe: "bb-selo-neutro", texto: "Sem teto" },
};

function SeloFaixa({ f }: { f: Faixa }) {
  const s = SELO[f];
  return (
    <span className={`bb-selo ${s.classe}`}>
      {f === "dentro" ? <IconeCheck tamanho={18} espessura={2.4} /> : <IconeAlerta tamanho={18} />}
      {s.texto}
    </span>
  );
}

function Consumo({ c }: { c: ResumoConsumo }) {
  const g = c.geral;
  const levantamento = (micro: bigint) => (c.tetoLevantamentoCentavos ? `${dolares(micro)} de ${formatarDolares(c.tetoLevantamentoCentavos)}` : dolares(micro));
  const saldo = g.tetoCentavos ? Math.max(0, g.tetoCentavos - microParaCentavos(g.usadoMicro)) : null;
  return (
    <section className="bb-conteudo mt-6" aria-labelledby="t-consumo">
      <div className="bb-cartao">
        <div className="bb-sec-cab">
          <h2 className="bb-titulo-sec" id="t-consumo">Consumo de {MESES[Number(c.mes.slice(5, 7)) - 1]}</h2>
          <p>
            Estimado pelo Panduno e acertado com o que o fornecedor informa.
            {c.atualizadoEm ? ` Atualizado ${momentoDoTeste(c.atualizadoEm)}.` : ""}
          </p>
        </div>
        {g.faixa === "atingido" && (
          <div role="alert" className="bb-aviso bb-aviso-erro mb-4">
            <IconeAlerta />
            <span><strong>Teto geral atingido.</strong> As conversas estão pausadas até o mês virar ou até você aumentar o teto. As lojas seguem usando os módulos.</span>
          </div>
        )}
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="bb-rotulo">Geral do mês</span>
          <span className="tabular-nums">
            <strong>{dolares(g.usadoMicro)}</strong>
            {g.tetoCentavos ? ` de ${formatarDolares(g.tetoCentavos)} · saldo ${formatarDolares(saldo)}` : " · sem teto geral definido (nada é gasto)"}
          </span>
        </div>
        <div className={`bb-barra mt-2 ${g.faixa === "perto" ? "bb-barra-perto" : g.faixa === "atingido" ? "bb-barra-cheia" : ""}`} role="img" aria-label={`${g.porcentagem}% do teto geral usado`}>
          <span style={{ width: `${g.porcentagem}%` }} />
        </div>

        <h3 className="bb-rotulo mb-1 mt-6">Por loja</h3>
        {c.lojas.length === 0 ? (
          <p className="bb-apoio">Nada foi gasto ainda. O consumo aparece aqui depois da primeira conversa.</p>
        ) : (
          <>
            <table className="bb-tabela">
              <thead>
                <tr><th scope="col">Loja</th><th scope="col">Levantamento</th><th scope="col">Neste mês</th><th scope="col">Situação</th></tr>
              </thead>
              <tbody>
                {c.lojas.map((l) => (
                  <tr key={l.tenantId}>
                    <td className="font-semibold">{l.nome}</td>
                    <td>{levantamento(l.levantamentoMicro)}</td>
                    <td>{dolares(l.mesMicro)}</td>
                    <td><SeloFaixa f={l.faixa} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="bb-lista-cel">
              {c.lojas.map((l) => (
                <li key={l.tenantId} className="bb-item-cel">
                  <span className="font-semibold">{l.nome}</span>
                  <span className="flex justify-between gap-3"><span className="bb-apoio">Levantamento</span><span className="tabular-nums">{levantamento(l.levantamentoMicro)}</span></span>
                  <span className="flex justify-between gap-3"><span className="bb-apoio">Neste mês</span><span className="tabular-nums">{dolares(l.mesMicro)}</span></span>
                  <SeloFaixa f={l.faixa} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
