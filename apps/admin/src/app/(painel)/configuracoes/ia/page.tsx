import { exigirAcesso } from "@/lib/sessao";
import { fornecedorPorId, modeloDe } from "@/lib/ia/catalogo";
import { historicoIa, situacaoIa } from "@/lib/ia/config";
import { simuladoLigado } from "@/lib/ia/teste-conexao";
import { CAMPO_CHAVE, dolaresParaCampo } from "@/lib/ia/regras";
import { diaEHora, legendaDoTeste, momentoDoTeste } from "@/lib/ia/textos";
import { IconeChave } from "@/components/icones";
import { PaginaIa, type DadosPagina } from "./controles";

export const metadata = { title: "Inteligência artificial" };
export const dynamic = "force-dynamic";

const LIMITE_HISTORICO = 10;

export default async function IaPage({ searchParams }: { searchParams: Promise<{ historico?: string }> }) {
  // Só o Dono: os outros perfis voltam ao Painel, e a ação do servidor recusa de novo.
  const eu = await exigirAcesso("ia", "tudo");
  const verTudo = (await searchParams).historico === "todo";
  const s = await situacaoIa(eu);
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
