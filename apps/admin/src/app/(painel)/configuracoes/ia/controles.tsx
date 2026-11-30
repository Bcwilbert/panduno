"use client";

import { useActionState, useState, useTransition } from "react";
import { FORNECEDORES, fornecedorPorId } from "@/lib/ia/catalogo";
import type { CampoConfig } from "@/lib/ia/regras";
import { TEXTO_RESULTADO, type ResultadoTeste } from "@/lib/ia/resultado-teste";
import { IconeAlerta, IconeCheck, IconeChave, IconeGirando, IconePausa, IconeRelogio } from "@/components/icones";
import { salvarIa, testarIa, type EstadoSalvar, type RespostaTeste } from "./actions";

export type DadosPagina = {
  cifraOk: boolean;
  chaveIlegivel: boolean;
  simulado: boolean;
  salvo: {
    ligada: boolean;
    fornecedor: string | null;
    fornecedorNome: string | null;
    modelo: string | null;
    modeloNome: string | null;
    chaveFim: string | null;
    tetoLevantamento: string;
    tetoMensal: string;
  };
  lojas: { tenantId: string; nome: string; desde: string | null }[];
  ultimoTeste: { resultado: ResultadoTeste; fornecedor: string; modelo: string; quando: string; legenda: string; por: string } | null;
};

const AVISO_GERAL: Record<NonNullable<EstadoSalvar["geral"]>, string> = {
  loja_recusada: "No piloto, só a Loja Modelo pode usar a inteligência artificial. Nada foi alterado.",
  endereco_livre: "O endereço do fornecedor vem da lista fixa e não pode ser enviado. Nada foi alterado.",
  sem_cifra: "A variável IA_ENCRYPTION_KEY não está configurada no servidor, então não dá para salvar nem testar.",
  sem_permissao: "Seu perfil não tem permissão para isto. Nada foi alterado.",
  falhou: "Não consegui salvar agora. Nada foi alterado. Tente de novo em instantes.",
};

export function PaginaIa({ dados }: { dados: DadosPagina }) {
  const { salvo, cifraOk } = dados;
  const [estado, salvar, salvando] = useActionState<EstadoSalvar, FormData>(salvarIa, { envio: 0 });
  const [fornecedor, setFornecedor] = useState(salvo.fornecedor ?? "");
  const [modelo, setModelo] = useState(salvo.modelo ?? "");
  const [ligada, setLigada] = useState(salvo.ligada);
  const [lojas, setLojas] = useState<string[]>(dados.lojas.filter((l) => l.desde).map((l) => l.tenantId));
  const [tetoLevantamento, setTetoLevantamento] = useState(salvo.tetoLevantamento);
  const [tetoMensal, setTetoMensal] = useState(salvo.tetoMensal);

  const forn = fornecedorPorId(fornecedor);
  const trocouFornecedor = !!salvo.fornecedor && fornecedor !== salvo.fornecedor;
  const erros = estado.erros ?? {};
  const nErros = Object.keys(erros).length;
  const desligado = !cifraOk;

  const erroDe = (campo: CampoConfig) =>
    erros[campo] ? (
      <span className="bb-msg-erro" id={`${campo}-erro`}>
        <IconeAlerta tamanho={16} />
        {erros[campo]}
      </span>
    ) : null;
  const descrito = (campo: CampoConfig, ajuda?: string) => [erros[campo] ? `${campo}-erro` : null, ajuda ?? null].filter(Boolean).join(" ") || undefined;

  const chaveSalvaVale = !!salvo.chaveFim && !trocouFornecedor;

  return (
    <div className="bb-conteudo">
      {!cifraOk && (
        <div role="alert" className="bb-aviso bb-aviso-erro">
          <IconeAlerta />
          <span>A variável IA_ENCRYPTION_KEY não está configurada no servidor, então não dá para salvar nem testar. Gere uma com <code>openssl rand -base64 32</code> e coloque no admin.env e no app.env.</span>
        </div>
      )}
      {dados.simulado && (
        <div role="status" className="bb-aviso bb-aviso-atencao">
          <IconeAlerta />
          <span><strong>Fornecedor simulado ligado.</strong> O teste de conexão não chama o fornecedor de verdade (IA_FORNECEDOR_SIMULADO). Desligue antes de usar com lojas.</span>
        </div>
      )}
      {cifraOk && dados.chaveIlegivel && (
        <div role="alert" className="bb-aviso bb-aviso-erro">
          <IconeAlerta />
          <span>A chave salva não pôde ser lida. Isso acontece quando a IA_ENCRYPTION_KEY do servidor muda. Cole a chave da API de novo e salve.</span>
        </div>
      )}
      {estado.ok && (
        <div role="status" className="bb-aviso bb-aviso-feito" key={`ok-${estado.envio}`}>
          <IconeCheck tamanho={20} />
          <span>Configuração salva. Vale para as lojas na próxima atualização, em até alguns minutos.</span>
        </div>
      )}
      {nErros > 0 && (
        <div role="alert" className="bb-aviso bb-aviso-erro" key={`erro-${estado.envio}`}>
          <IconeAlerta />
          <span>{nErros === 1 ? "Não salvei a configuração. Confira o campo marcado abaixo." : `Não salvei a configuração. Confira os ${nErros} campos marcados abaixo.`}</span>
        </div>
      )}
      {estado.geral && (
        <div role="alert" className="bb-aviso bb-aviso-erro" key={`geral-${estado.envio}`}>
          <IconeAlerta />
          <span>{AVISO_GERAL[estado.geral]}</span>
        </div>
      )}

      <Situacao dados={dados} />

      <form action={salvar} className="flex flex-col gap-6" aria-label="Configuração da inteligência artificial" noValidate>
        <section className="bb-cartao" aria-labelledby="t-con">
          <div className="bb-sec-cab">
            <h2 className="bb-titulo-sec" id="t-con">Conexão com o fornecedor</h2>
            <p>O fornecedor e o modelo vêm de uma lista fixa. A chave fica guardada cifrada e só os 4 últimos caracteres aparecem.</p>
          </div>
          <div className="bb-grade-2">
            <div className="bb-grupo">
              <label className="bb-rotulo" htmlFor="fornecedor">Fornecedor</label>
              <select
                id="fornecedor"
                name="fornecedor"
                className="bb-campo"
                value={fornecedor}
                disabled={desligado}
                aria-invalid={erros.fornecedor ? true : undefined}
                aria-describedby={descrito("fornecedor")}
                onChange={(e) => {
                  setFornecedor(e.target.value);
                  setModelo(e.target.value === salvo.fornecedor ? (salvo.modelo ?? "") : "");
                }}
              >
                {!fornecedor && <option value="">Escolha o fornecedor</option>}
                {FORNECEDORES.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
              </select>
              {erroDe("fornecedor")}
            </div>
            <div className="bb-grupo">
              <label className="bb-rotulo" htmlFor="modelo">Modelo</label>
              <select
                id="modelo"
                name="modelo"
                className="bb-campo"
                value={modelo}
                disabled={desligado || !forn}
                aria-invalid={erros.modelo ? true : undefined}
                aria-describedby={descrito("modelo", "modelo-ajuda")}
                onChange={(e) => setModelo(e.target.value)}
              >
                {!modelo && <option value="">{forn ? `Escolha o modelo da ${forn.nome}` : "Escolha o fornecedor primeiro"}</option>}
                {forn?.modelos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select>
              <span className="bb-ajuda" id="modelo-ajuda">Só aparecem os modelos do fornecedor escolhido.</span>
              {erroDe("modelo")}
            </div>
          </div>

          <div className="bb-grupo mt-4">
            <label className="bb-rotulo" htmlFor="chave">Chave da API</label>
            <input
              id="chave"
              name="chave"
              type="password"
              autoComplete="off"
              spellCheck={false}
              className="bb-campo font-mono"
              disabled={desligado}
              placeholder={chaveSalvaVale ? `Deixe em branco para manter a chave ••••${salvo.chaveFim}` : "Cole a chave da API"}
              aria-invalid={erros.chave ? true : undefined}
              aria-describedby={descrito("chave", "chave-ajuda")}
            />
            <span className="bb-ajuda" id="chave-ajuda">
              {chaveSalvaVale ? `Salva: ••••${salvo.chaveFim}. Cole uma chave nova só se quiser substituir.` : "Cole a chave criada na conta do fornecedor."}
            </span>
            {erroDe("chave")}
          </div>
          {trocouFornecedor && (
            <div className="bb-aviso bb-aviso-atencao mt-4">
              <IconeAlerta />
              <span>
                Você trocou de {salvo.fornecedorNome} para {forn?.nome ?? "outro fornecedor"}. Cole a chave da {forn?.nome ?? "nova conta"}: a chave atual não é enviada ao novo fornecedor, nem no teste. Se houver conversa aberta, o titular vai ver o aviso de novo antes de continuar.
              </span>
            </div>
          )}

          <hr className="bb-divisor mb-4 mt-6" />
          <label className="bb-linha-check">
            <input type="checkbox" name="ligada" checked={ligada && cifraOk} disabled={desligado} onChange={(e) => setLigada(e.target.checked)} />
            <span className="bb-caixa-check"><IconeCheck tamanho={18} espessura={2.6} /></span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-semibold">Inteligência artificial ligada</span>
              <span className="bb-legenda">Desligada, nenhuma loja conversa com o Panduno e nada é gasto.</span>
            </span>
          </label>
        </section>

        <section className="bb-cartao" aria-labelledby="t-lojas">
          <div className="bb-sec-cab">
            <h2 className="bb-titulo-sec" id="t-lojas">Lojas que podem usar</h2>
            <p>No piloto, só a Loja Modelo pode conversar com o Panduno. Lojas de clientes não aparecem aqui.</p>
          </div>
          {dados.lojas.length === 0 ? (
            <p className="bb-apoio">Nenhuma Loja Modelo cadastrada ainda.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {dados.lojas.map((l) => (
                <label key={l.tenantId} className="bb-linha-check">
                  <input
                    type="checkbox"
                    name="loja"
                    value={l.tenantId}
                    disabled={desligado}
                    checked={lojas.includes(l.tenantId)}
                    onChange={(e) => setLojas((ls) => (e.target.checked ? [...ls, l.tenantId] : ls.filter((x) => x !== l.tenantId)))}
                  />
                  <span className="bb-caixa-check"><IconeCheck tamanho={18} espessura={2.6} /></span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{l.nome}</span>
                    <span className="bb-legenda">{l.desde ? `Habilitada desde ${l.desde}` : "Não habilitada"}</span>
                  </span>
                  <span className="bb-etiqueta">Loja modelo</span>
                </label>
              ))}
            </div>
          )}
        </section>

        <section className="bb-cartao" aria-labelledby="t-tetos">
          <div className="bb-sec-cab">
            <h2 className="bb-titulo-sec" id="t-tetos">Tetos de gasto</h2>
            <p>Sem teto, ou com teto zero, a IA não gasta nada. Ao chegar no teto, a conversa pausa e a loja segue usando os módulos.</p>
          </div>
          <div className="bb-grade-2">
            <CampoDolar
              id="tetoLevantamento"
              rotulo="Teto por levantamento de loja"
              ajuda="Vale para a conversa inteira de uma loja, com as retomadas. Sugestão: US$ 1,00."
              valor={tetoLevantamento}
              mudar={setTetoLevantamento}
              erro={erros.tetoLevantamento}
              desligado={desligado}
            />
            <CampoDolar
              id="tetoMensal"
              rotulo="Teto geral do mês"
              ajuda="Soma de todas as lojas no mês. Recomeça no dia 1º."
              valor={tetoMensal}
              mudar={setTetoMensal}
              erro={erros.tetoMensal}
              desligado={desligado}
            />
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <button type="submit" className="bb-btn bb-btn-principal bb-btn-bloco-celular" disabled={salvando || desligado}>
            {salvando ? "Salvando…" : "Salvar configuração"}
          </button>
          <span className="bb-legenda">Toda mudança fica no histórico, com quem mudou e quando.</span>
        </div>
      </form>

      <TesteConexao
        bloqueio={
          !cifraOk
            ? "Configure a IA_ENCRYPTION_KEY antes de testar."
            : dados.chaveIlegivel
              ? "Cole a chave de novo e salve antes de testar."
              : !salvo.chaveFim
                ? "Salve a chave antes de testar."
                : trocouFornecedor
                  ? "Salve a configuração nova antes de testar."
                  : null
        }
        ultimo={dados.ultimoTeste}
      />
    </div>
  );
}

function Situacao({ dados }: { dados: DadosPagina }) {
  const { salvo, cifraOk, ultimoTeste } = dados;
  const ligada = salvo.ligada && cifraOk;
  return (
    <section className="bb-cartao" aria-labelledby="t-sit">
      <div className="bb-sec-cab"><h2 className="bb-titulo-sec" id="t-sit">Situação</h2></div>
      <dl className="bb-situacao">
        <div>
          <dt>Inteligência artificial</dt>
          <dd>
            {ligada ? (
              <span className="bb-selo bb-selo-feito"><IconeCheck tamanho={18} espessura={2.4} />Ligada</span>
            ) : (
              <span className="bb-selo bb-selo-neutro"><IconePausa />Desligada</span>
            )}
          </dd>
        </div>
        <div>
          <dt>Fornecedor e modelo</dt>
          {salvo.fornecedorNome ? (
            <dd>{salvo.fornecedorNome}<br /><span className="bb-apoio">{salvo.modeloNome ?? "Modelo não escolhido"}</span></dd>
          ) : (
            <dd className="bb-apoio">Não configurado</dd>
          )}
        </div>
        <div>
          <dt>Chave da API</dt>
          {salvo.chaveFim ? (
            <dd><span className="bb-chave"><IconeChave /><code>••••{salvo.chaveFim}</code></span></dd>
          ) : (
            <dd className="bb-apoio">Nenhuma chave salva</dd>
          )}
        </div>
        <div>
          <dt>Último teste</dt>
          {ultimoTeste ? (
            <dd>
              {ultimoTeste.resultado === "ok" ? (
                <span className="bb-selo bb-selo-feito"><IconeCheck tamanho={18} espessura={2.4} />Funcionando</span>
              ) : (
                <span className="bb-selo bb-selo-erro"><IconeAlerta tamanho={18} />Falhou</span>
              )}
              <br />
              <span className="bb-legenda tabular-nums">{ultimoTeste.legenda}</span>
            </dd>
          ) : (
            <dd className="bb-apoio">Ainda não testado</dd>
          )}
        </div>
      </dl>
    </section>
  );
}

function CampoDolar(p: { id: "tetoLevantamento" | "tetoMensal"; rotulo: string; ajuda: string; valor: string; mudar: (v: string) => void; erro?: string; desligado: boolean }) {
  return (
    <div className="bb-grupo">
      <label className="bb-rotulo" htmlFor={p.id}>{p.rotulo}</label>
      <div className="bb-prefixo">
        <span aria-hidden="true">US$</span>
        <input
          id={p.id}
          name={p.id}
          inputMode="decimal"
          autoComplete="off"
          className="bb-campo"
          value={p.valor}
          disabled={p.desligado}
          onChange={(e) => p.mudar(e.target.value)}
          aria-invalid={p.erro ? true : undefined}
          aria-describedby={[p.erro ? `${p.id}-erro` : null, `${p.id}-ajuda`].filter(Boolean).join(" ")}
        />
      </div>
      <span className="bb-ajuda" id={`${p.id}-ajuda`}>{p.ajuda}</span>
      {p.erro && (
        <span className="bb-msg-erro" id={`${p.id}-erro`}>
          <IconeAlerta tamanho={16} />
          {p.erro}
        </span>
      )}
    </div>
  );
}

function TesteConexao({ bloqueio, ultimo }: { bloqueio: string | null; ultimo: DadosPagina["ultimoTeste"] }) {
  const [testando, iniciar] = useTransition();
  const [resposta, setResposta] = useState<RespostaTeste | null>(null);
  const mostrado: DadosPagina["ultimoTeste"] = resposta?.ok
    ? { resultado: resposta.resultado, fornecedor: resposta.fornecedor, modelo: resposta.modelo, quando: resposta.quando, legenda: "", por: resposta.por }
    : resposta
      ? null
      : ultimo;
  return (
    <section className="bb-cartao" aria-labelledby="t-teste">
      <div className="bb-sec-cab">
        <h2 className="bb-titulo-sec" id="t-teste">Testar conexão</h2>
        <p>Faz uma única chamada curta ao fornecedor com a configuração salva. Não envia nada de nenhuma loja.</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          className="bb-btn bb-btn-secundario bb-btn-bloco-celular"
          disabled={testando || !!bloqueio}
          aria-describedby={bloqueio ? "teste-bloqueio" : undefined}
          onClick={() => iniciar(async () => setResposta(await testarIa()))}
        >
          {testando && <IconeGirando className="bb-gira" />}
          {testando ? "Testando…" : "Testar conexão"}
        </button>
        {bloqueio && <span className="bb-legenda" id="teste-bloqueio">{bloqueio}</span>}
      </div>
      <div role="status" aria-live="polite" className="mt-4 empty:hidden">
        {mostrado && <AvisoTeste t={mostrado} />}
        {resposta && !resposta.ok && (
          <div className="bb-aviso bb-aviso-erro">
            <IconeAlerta />
            <span>
              {resposta.motivo === "sem_config"
                ? "Salve o fornecedor, o modelo e a chave antes de testar."
                : resposta.motivo === "chave_ilegivel"
                  ? "A chave salva não pôde ser lida. Cole a chave da API de novo e salve."
                : resposta.motivo === "sem_cifra"
                  ? "A variável IA_ENCRYPTION_KEY não está configurada no servidor."
                  : resposta.motivo === "sem_permissao"
                    ? "Seu perfil não tem permissão para isto."
                    : "Não consegui testar agora. Tente de novo em instantes."}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}

function AvisoTeste({ t }: { t: NonNullable<DadosPagina["ultimoTeste"]> }) {
  const info = TEXTO_RESULTADO[t.resultado];
  const quando = `Testado ${t.quando}${t.por ? ` por ${t.por}` : ""}.`;
  const icone = t.resultado === "ok" ? <IconeCheck tamanho={20} /> : t.resultado === "demora" ? <IconeRelogio /> : <IconeAlerta />;
  return (
    <div className={`bb-aviso bb-aviso-${info.tom}`}>
      {icone}
      <span>
        <strong>{info.titulo}</strong>{" "}
        {t.resultado === "ok" ? `${t.fornecedor}, ${t.modelo}. ${quando}` : `${info.texto} ${quando}`}
      </span>
    </div>
  );
}
