"use client";

// A1: a conversa com o Panduno (onboarding-ia, ticket 05). A tela mostra sempre o que está gravado no servidor (a
// resposta de cada envio traz a conversa inteira); o que é só da tela é a mensagem que está saindo agora.
// Acessibilidade: a resposta do Panduno entra inteira no role="log" (anunciada uma vez), a espera é texto real, o foco
// volta ao campo depois de enviar e a resposta não move o foco.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { EstadoDaConversa, MensagemTela } from "@/lib/onboarding/conversa";
import { IconeAlerta, IconeCheck, IconeLapis, IconeRelogio, IconeSeta } from "@/components/icones";
import { ProgressoDaConversa } from "./progresso";
import { enviar } from "./actions";

// esgotado: o fornecedor falhou três vezes nesta mensagem; liberaEm é quando uma nova tentativa passa a ser aceita.
type Pendente = { chave: string; texto: string; estado: "enviando" | "falhou" | "demorando" | "esgotado"; liberaEm?: number };

const RESPOSTAS_RAPIDAS = ["Não sei", "Prefiro não dizer", "Depois eu vejo"];
// Tempos da espera (declarados no PR): "Ainda pensando…" aos 10 s; "Está demorando" aos 30 s (o tempo limite da chamada).
const AINDA_PENSANDO_MS = 10_000;
const DEMORANDO_MS = 30_000;

const novaChave = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

const diaDe = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
function rotuloDoDia(iso: string): string {
  const d = new Date(iso);
  if (diaDe(iso) === diaDe(new Date().toISOString())) return "Hoje";
  const t = d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long" });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// Separador de data (especificação A1): linha centralizada, 13 px Espresso 600, traços de 2 px Espresso 100.
function Separador({ rotulo }: { rotulo: string }) {
  return (
    <p className="flex items-center gap-3 text-[13px] font-semibold text-suave">
      <span className="h-0.5 flex-1 bg-linha" aria-hidden="true" />
      {rotulo}
      <span className="h-0.5 flex-1 bg-linha" aria-hidden="true" />
    </p>
  );
}

export function Avatar() {
  return (
    <span className="bb-avatar" aria-hidden="true">
      {/* Símbolo simplificado do kit (o brand book pede o simplificado entre 16 e 48 px). Nunca animado. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/simbolo-micro.svg" alt="" width={30} height={30} />
    </span>
  );
}

export function TopoDaConversa({ acao }: { acao?: React.ReactNode }) {
  return (
    <header className="bb-topo">
      <div className="flex min-w-0 items-center gap-3">
        <span className="hidden min-[480px]:flex lg:hidden"><Avatar /></span>
        <span className="flex flex-col lg:hidden">
          <span className="font-bold leading-5">Panduno</span>
          <span className="bb-legenda">Assistente automático</span>
        </span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-horizontal.svg" alt="Panduno" width={200} className="hidden h-auto w-[200px] lg:block" />
      </div>
      {acao}
    </header>
  );
}

export function Conversa({
  mensagensIniciais,
  estadoInicial,
  pausadaNoInicio,
  limite,
}: {
  mensagensIniciais: MensagemTela[];
  estadoInicial: EstadoDaConversa;
  pausadaNoInicio: boolean;
  limite: number;
}) {
  const router = useRouter();
  const [mensagens, setMensagens] = useState(mensagensIniciais);
  const [pendente, setPendente] = useState<Pendente | null>(() => {
    // Mensagem do titular que ficou sem resposta (a rede caiu, o fornecedor falhou): aparece com "Tentar de novo".
    const ultima = mensagensIniciais[mensagensIniciais.length - 1];
    if (!ultima || ultima.autor !== "TITULAR" || ultima.respondida || !ultima.chave) return null;
    if (ultima.liberaEmSegundos !== null) return { chave: ultima.chave, texto: ultima.texto, estado: "esgotado", liberaEm: Date.now() + ultima.liberaEmSegundos * 1000 };
    return { chave: ultima.chave, texto: ultima.texto, estado: "falhou" };
  });
  // Turno esgotado: "Tentar de novo" só aparece na hora em que a nova tentativa é aceita, sem recarregar.
  const [liberadoEm, setLiberadoEm] = useState<number | null>(null);
  const liberado = pendente?.estado === "esgotado" && (pendente.liberaEm ?? 0) <= (liberadoEm ?? 0);
  useEffect(() => {
    if (pendente?.estado !== "esgotado") return;
    const falta = (pendente.liberaEm ?? 0) - Date.now();
    // O temporizador pode disparar 1 ms antes: marca pelo menos a hora liberada, senão o botão ficaria escondido.
    const t = setTimeout(() => setLiberadoEm(Math.max(Date.now(), pendente.liberaEm ?? 0)), Math.max(0, falta));
    return () => clearTimeout(t);
  }, [pendente]);
  const [pausada, setPausada] = useState(pausadaNoInicio);
  const [semConexao, setSemConexao] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [fase, setFase] = useState<0 | 1 | 2>(0);
  const [, iniciar] = useTransition();
  const campo = useRef<HTMLTextAreaElement>(null);
  const lista = useRef<HTMLOListElement>(null);
  const [noFim, setNoFim] = useState(true);

  // Quando o servidor manda a conversa de novo (router.refresh), a tela passa a mostrar a versão gravada.
  const [estado, setEstado] = useState(estadoInicial);
  const [base, setBase] = useState(mensagensIniciais);
  if (base !== mensagensIniciais) {
    setBase(mensagensIniciais);
    setMensagens(mensagensIniciais);
    setEstado(estadoInicial);
  }

  // Espera: "Escrevendo…", depois "Ainda pensando…", depois o aviso de demora com "Tentar de novo".
  const enviando = pendente?.estado === "enviando";
  useEffect(() => {
    if (!enviando) return;
    const t1 = setTimeout(() => setFase(1), AINDA_PENSANDO_MS);
    const t2 = setTimeout(() => setFase(2), DEMORANDO_MS);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [enviando]);

  useEffect(() => {
    const on = () => setSemConexao(false);
    const off = () => setSemConexao(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  // Rola até o fim quando chega mensagem nova, se a pessoa já estava no fim.
  useLayoutEffect(() => {
    if (noFim) window.scrollTo({ top: document.body.scrollHeight });
  }, [mensagens, pendente, fase, noFim]);
  useEffect(() => {
    const aoRolar = () => setNoFim(window.innerHeight + window.scrollY >= document.body.scrollHeight - 80);
    window.addEventListener("scroll", aoRolar, { passive: true });
    return () => window.removeEventListener("scroll", aoRolar);
  }, []);

  const mandar = useCallback(
    (chave: string, conteudo: string) => {
      setErro(null);
      setFase(0);
      setPendente({ chave, texto: conteudo, estado: "enviando" });
      iniciar(async () => {
        try {
          const r = await enviar(conteudo, chave);
          setMensagens(r.mensagens);
          setEstado(r.estado);
          const res = r.resultado;
          if (res.ok) setPendente(null);
          else if (res.motivo === "limite") setPendente(null);
          else if (res.motivo === "pausada") {
            setPendente(null);
            setPausada(true);
          } else if (res.motivo === "tentativas_esgotadas") setPendente({ chave, texto: conteudo, estado: "esgotado", liberaEm: Date.now() + res.liberaEmSegundos * 1000 });
          else if (res.motivo === "ciencia") router.refresh();
          else if (res.motivo === "concluida") router.replace("/conhecer-a-loja/resultado");
          else if (res.motivo === "demora") setPendente({ chave, texto: conteudo, estado: "demorando" });
          else if (res.motivo === "em_andamento") {
            // Outra aba ou um toque duplo já está processando este turno: busca de novo daqui a pouco.
            setTimeout(() => router.refresh(), 3000);
            setPendente(null);
          } else if (res.motivo === "grande") {
            setPendente(null);
            setTexto(conteudo);
            setErro("Sua mensagem passou do limite. Divida em duas partes.");
          } else if (res.motivo === "vazia") setPendente(null);
          else setPendente({ chave, texto: conteudo, estado: "falhou" });
        } catch {
          setSemConexao(typeof navigator !== "undefined" && !navigator.onLine);
          setPendente({ chave, texto: conteudo, estado: "falhou" });
        }
      });
      campo.current?.focus();
    },
    [router],
  );

  const ocupado = pendente?.estado === "enviando";
  const grande = texto.length > limite;
  const podeEnviar = !!texto.trim() && !ocupado && !grande && !pausada && !pendente && !estado.limite;
  const enviarDigitado = () => {
    if (!podeEnviar) return;
    const conteudo = texto.trim();
    setTexto("");
    mandar(novaChave(), conteudo);
  };

  // Enter envia no computador; no celular (toque) o Enter quebra a linha e o envio é pelo botão.
  const aoTeclar = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;
    e.preventDefault();
    enviarDigitado();
  };

  // O campo cresce até cerca de 5 linhas.
  useLayoutEffect(() => {
    const c = campo.current;
    if (!c) return;
    c.style.height = "auto";
    c.style.height = `${Math.min(c.scrollHeight, 136)}px`;
  }, [texto]);

  const ultimaDoPanduno = mensagens.length > 0 && mensagens[mensagens.length - 1].autor === "PANDUNO";
  const mostrarRapidas = ultimaDoPanduno && !pendente && !pausada && !estado.limite;
  // Devolução do assunto: "Está certo" e "Quero corrigir"; nas outras perguntas, as respostas de lacuna.
  const rapidas = estado.conferindo
    ? [{ texto: "Está certo", icone: <IconeCheck tamanho={18} /> }, { texto: "Quero corrigir", icone: <IconeLapis tamanho={18} /> }]
    : RESPOSTAS_RAPIDAS.map((texto) => ({ texto, icone: null }));

  return (
    <div className="bb-tela flex flex-col">
      <TopoDaConversa acao={<Link href="/" className="bb-btn bb-btn-secundario bb-btn-aux">Continuar depois</Link>} />
      <ProgressoDaConversa itens={estado.progresso} />

      <main className="mx-auto flex w-full max-w-[720px] flex-1 flex-col px-5 pb-6 pt-5">
        <ol ref={lista} role="log" aria-live="polite" aria-label="Conversa com o Panduno" className="flex flex-col gap-3">
          {mensagens.map((m, i) => {
            const anterior = mensagens[i - 1];
            const novoDia = !anterior || diaDe(anterior.criadoEm) !== diaDe(m.criadoEm);
            // Todo separador (dia novo ou "Hoje, você voltou") abre sequência nova: avatar, nome e etiqueta de novo.
            const inicioDaSequencia = m.autor === "PANDUNO" && (!anterior || anterior.autor !== "PANDUNO" || novoDia || m.retomada);
            return (
              <li key={m.id} className="flex flex-col gap-3">
                {(novoDia || m.retomada) && <Separador rotulo={m.retomada ? `${rotuloDoDia(m.criadoEm)}, você voltou` : rotuloDoDia(m.criadoEm)} />}
                {m.autor === "PANDUNO" ? (
                  <div className="flex items-start gap-3">
                    {inicioDaSequencia ? <Avatar /> : <span className="w-11 flex-none" />}
                    <div className="flex min-w-0 flex-col gap-1">
                      {inicioDaSequencia && (
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold">Panduno</span>
                          <span className="bb-etiqueta">Assistente automático</span>
                        </span>
                      )}
                      <p className="bb-balao-panduno">{m.texto}</p>
                    </div>
                  </div>
                ) : (
                  !(pendente && pendente.chave === m.chave) && <p className="bb-balao-titular self-end">{m.texto}</p>
                )}
              </li>
            );
          })}
          {pendente && (
            <li className="flex flex-col items-end gap-1">
              <p className={`bb-balao-titular ${pendente.estado === "falhou" || pendente.estado === "esgotado" ? "bb-falhou" : ""}`}>{pendente.texto}</p>
              {pendente.estado === "esgotado" && (
                <div className="flex max-w-[560px] flex-col items-end gap-1 text-right">
                  <div className="flex flex-col items-end gap-1" role="alert">
                    <span className="flex items-center gap-1.5 text-[16px] font-semibold text-alerta"><IconeAlerta tamanho={20} />Não foi enviada.</span>
                    <span className="bb-apoio text-[16px]">Sua mensagem está guardada. Tente de novo em alguns minutos ou continue depois pelo Início.</span>
                  </div>
                  {/* Fora do role="alert": o botão que aparece na hora liberada não faz o leitor de tela repetir o alerta. */}
                  {liberado && (
                    <button type="button" className="bb-btn bb-btn-terciario bb-btn-aux" onClick={() => mandar(pendente.chave, pendente.texto)}>Tentar de novo</button>
                  )}
                </div>
              )}
              {pendente.estado === "falhou" && (
                <span className="flex items-center gap-1 text-[15px]" role="alert">
                  Não foi enviada.
                  <button type="button" className="bb-btn bb-btn-terciario bb-btn-aux" onClick={() => mandar(pendente.chave, pendente.texto)}>Tentar de novo</button>
                </span>
              )}
            </li>
          )}
          {pendente && pendente.estado !== "falhou" && pendente.estado !== "esgotado" && (
            <li className="flex items-start gap-3">
              <Avatar />
              {pendente.estado === "demorando" || fase === 2 ? (
                <div className="bb-aviso bb-aviso-atencao flex-col items-start gap-2" role="status">
                  <span className="flex items-start gap-2"><IconeRelogio /><span>Está demorando mais que o normal. Sua mensagem está guardada.</span></span>
                  {pendente.estado === "demorando" && (
                    <button type="button" className="bb-btn bb-btn-secundario bb-btn-aux" onClick={() => mandar(pendente.chave, pendente.texto)}>Tentar de novo</button>
                  )}
                </div>
              ) : (
                <div className="bb-balao-panduno flex items-center gap-3" aria-busy="true">
                  <span className="bb-pontos" aria-hidden="true"><i /><i /><i /></span>
                  <span className="bb-legenda">{fase === 1 ? "Ainda pensando…" : "Escrevendo…"}</span>
                </div>
              )}
            </li>
          )}
          {estado.limite && !estado.fim && !pausada && (
            <li className="flex items-start gap-3">
              <Avatar />
              <p className="bb-balao-panduno">Já conversamos bastante. Vou te mostrar o que entendi até aqui, e o que faltou fica em aberto para você completar depois.</p>
            </li>
          )}
          {pausada && (
            <li className="flex items-start gap-3">
              <Avatar />
              <p className="bb-balao-panduno">Agora não consigo continuar a conversa. Guardei tudo o que você contou. Você já pode usar os checklists, e a gente continua depois.</p>
            </li>
          )}
        </ol>
      </main>

      {!noFim && (
        <div className="pointer-events-none sticky bottom-[150px] z-10 flex justify-center">
          <button type="button" className="bb-btn bb-btn-secundario bb-btn-aux pointer-events-auto" onClick={() => {
              window.scrollTo({ top: document.body.scrollHeight });
              setNoFim(true);
            }}>
            Ir para a última mensagem
          </button>
        </div>
      )}

      {(estado.limite || estado.fim) && !pausada && !pendente ? (
        <section className="bb-compositor" aria-labelledby="t-limite">
          <div className="mx-auto flex max-w-[720px] flex-col gap-3">
            <div>
              <h2 id="t-limite" className="font-bold">Vamos ver o que eu entendi</h2>
              <p className="bb-apoio">{estado.fim ? "Você confere e corrige o que precisar antes de eu sugerir qualquer coisa." : "Você confere, corrige o que precisar e o que faltou fica em aberto."}</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Link href="/conhecer-a-loja/retrato" className="bb-btn bb-btn-principal">Ver o que eu entendi</Link>
              <Link href="/checklists" className="bb-btn bb-btn-terciario">Ir para os checklists</Link>
            </div>
          </div>
        </section>
      ) : pausada ? (
        <section className="bb-compositor" aria-labelledby="t-pausa">
          <div className="mx-auto flex max-w-[720px] flex-col gap-3">
            <div>
              <h2 id="t-pausa" className="font-bold">A conversa está pausada</h2>
              <p className="bb-apoio">Quando ela voltar, você continua do mesmo ponto pelo Início.</p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Link href="/checklists" className="bb-btn bb-btn-principal">Ir para os checklists</Link>
              <Link href="/" className="bb-btn bb-btn-terciario">Voltar ao Início</Link>
            </div>
          </div>
        </section>
      ) : (
        <section className="bb-compositor" aria-label="Responder ao Panduno">
          <div className="mx-auto flex max-w-[720px] flex-col gap-2">
            {semConexao && (
              <p className="bb-aviso bb-aviso-erro" role="alert"><IconeAlerta /><span>Sem conexão. Sua mensagem ficou guardada aqui.</span></p>
            )}
            {mostrarRapidas && (
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Respostas rápidas">
                {rapidas.map((r) => (
                  <button key={r.texto} type="button" className="bb-chip" onClick={() => mandar(novaChave(), r.texto)}>
                    {r.icone}
                    {r.texto}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2">
              <label htmlFor="resposta" className="sr-only">Sua resposta</label>
              <textarea
                id="resposta"
                ref={campo}
                rows={1}
                value={texto}
                onChange={(e) => {
                  setTexto(e.target.value);
                  setErro(null);
                }}
                onKeyDown={aoTeclar}
                disabled={ocupado || pendente?.estado === "esgotado"}
                placeholder={ocupado ? "Espere a resposta do Panduno" : "Escreva sua resposta"}
                className="bb-campo-texto"
                aria-invalid={grande || !!erro ? true : undefined}
                aria-describedby="resposta-ajuda"
              />
              <button type="button" className="bb-btn bb-btn-principal bb-btn-icone flex-none" aria-label="Enviar resposta" disabled={!podeEnviar} onClick={enviarDigitado}>
                <IconeSeta />
              </button>
            </div>
            <div id="resposta-ajuda">
              {grande || erro ? (
                <p className="flex items-center gap-1.5 text-[13px] font-semibold text-alerta" role="alert"><IconeAlerta tamanho={16} />{erro ?? "Sua mensagem passou do limite. Divida em duas partes."}</p>
              ) : texto.length >= limite * 0.9 ? (
                <p className="bb-legenda tabular-nums">{texto.length.toLocaleString("pt-BR")} de {limite.toLocaleString("pt-BR")} caracteres</p>
              ) : null}
            </div>
            <p className="bb-legenda">
              Assistente automático. O que você conta aqui é processado por um fornecedor de IA, inclusive fora do Brasil.{" "}
              <Link href="/conhecer-a-loja/dados" className="font-semibold underline underline-offset-4">Como seus dados são usados</Link>
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
