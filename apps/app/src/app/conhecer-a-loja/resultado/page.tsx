import Link from "next/link";
import { redirect } from "next/navigation";
import { exigirLoja } from "@/lib/loja";
import { situacaoOnboarding } from "@/lib/onboarding/conversa";
import { obterResultado } from "@/lib/onboarding/resultado";
import { DADO_ESSENCIAL, horaLegivel, type Sugestao } from "@/lib/onboarding/sugestao";
import { IconeAlerta, IconeCaixa, IconeInfo, IconeMenos, IconeRelogio, IconeSeta2 } from "@/components/icones";
import { TopoDaConversa } from "../conversa";

export const metadata = { title: "O que eu separei para você" };
export const dynamic = "force-dynamic";

// A4: resultado (onboarding-ia, ticket 08). Só depois da confirmação explícita do retrato. Nada é criado na loja: sem
// botões de aplicar ("Usar este", "Ajustar" e "Agora não" são da fatia B).
export default async function ResultadoPage() {
  const ctx = await exigirLoja();
  const s = await situacaoOnboarding(ctx);
  if (!s.elegivel) redirect("/");
  const r = await obterResultado(ctx);
  if (!r) redirect("/conhecer-a-loja/retrato");
  return (
    <div className="bb-tela flex flex-col">
      <TopoDaConversa acao={<Link href="/" className="bb-link gap-1"><IconeSeta2 />Início</Link>} />
      <main className="mx-auto flex w-full max-w-[720px] flex-col gap-5 px-5 pb-10 pt-6">
        <div className="flex flex-col gap-1">
          <h1 className="bb-titulo">O que eu separei para você</h1>
          <p className="bb-apoio">É só uma sugestão: nada muda na rotina da sua equipe.</p>
        </div>

        <section className="bb-cartao" aria-labelledby="t-loja">
          <h2 id="t-loja" className="mb-2 font-titulo text-[22px] font-medium leading-7">Como a sua loja funciona</h2>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {r.resumo.map((l, i) => <li key={i}><LinhaDoResumo linha={l} /></li>)}
          </ul>
          <Link href="/conhecer-a-loja/retrato" className="bb-btn bb-btn-terciario bb-btn-aux mt-2 -ml-3">Corrigir o retrato</Link>
        </section>

        <section aria-labelledby="t-pontos" className="flex flex-col gap-3">
          <h2 id="t-pontos" className="font-titulo text-[22px] font-medium leading-7">Pontos de atenção</h2>
          {r.pontos.length === 0 ? (
            <p className="bb-apoio">Não vi nada que precise de atenção agora.</p>
          ) : (
            r.pontos.map((p) => (
              <div key={p.regra} className="bb-aviso bb-aviso-atencao flex-col gap-1">
                <span className="flex items-start gap-2"><IconeAlerta className="mt-0.5 flex-none text-mel-escuro" /><span>{p.texto}</span></span>
                <span className="bb-legenda pl-7">Porque você disse: “{p.trecho}”</span>
              </div>
            ))
          )}
        </section>

        <section aria-labelledby="t-sugestao" className="flex flex-col gap-3">
          <h2 id="t-sugestao" className="font-titulo text-[22px] font-medium leading-7">Checklist sugerido</h2>
          <CartaoSugestao s={r.sugestao} />
        </section>

        <Link href="/checklists" className="bb-btn bb-btn-principal self-start">Ir para os checklists</Link>
      </main>
    </div>
  );
}

// "rótulo: valor" (especificação A4): rótulo em 600, valor em 400, "não informado" sempre escrito em Espresso 600 e
// horários com algarismos de largura fixa. Linha sem dois-pontos (resumo antigo) sai como veio.
function LinhaDoResumo({ linha }: { linha: string }) {
  const i = linha.indexOf(": ");
  if (i < 0) return <>{linha}</>;
  const partes = linha.slice(i + 2).split(/(n[ãa]o informad[oa]s?)/);
  return (
    <span className="tabular-nums">
      <span className="font-semibold">{linha.slice(0, i + 1)}</span>{" "}
      {partes.map((p, k) => (/^n[ãa]o informad/.test(p) ? <span key={k} className="text-suave">{p}</span> : <span key={k}>{p}</span>))}
    </span>
  );
}

function Cabeca({ nome, versao, selo }: { nome: string; versao: number; selo?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-12 w-12 flex-none items-center justify-center rounded-2xl bg-rosa text-rosa-texto"><IconeCaixa /></span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="font-titulo text-[22px] font-medium leading-7">{nome}</span>
        <span className="flex flex-wrap gap-2">
          <span className="inline-flex h-7 items-center rounded-full bg-linha px-2.5 text-[13px] font-semibold">Modelo Panduno · versão {versao}</span>
          {selo}
        </span>
      </span>
    </div>
  );
}

// Selo do brand book: 36 px, canto total, 14 px 600, sempre com ícone e palavra.
function Selo({ tom, icone, children }: { tom: "mel" | "neutro"; icone: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-semibold ${tom === "mel" ? "bg-mel-claro text-mel-escuro" : "bg-linha text-espresso"}`}>
      {icone}
      {children}
    </span>
  );
}
const NaoInformado = () => <span className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-linha px-3.5 text-[14px] font-semibold"><IconeMenos />Não informado</span>;

function CartaoSugestao({ s }: { s: Sugestao }) {
  if (s.tipo === "nao_aplica") {
    return (
      <div className="bb-aviso border-2 border-borda bg-white">
        <IconeInfo />
        <span>Pelo que você contou, não há abertura de caixa nesta loja, então não separei checklist de caixa.</span>
      </div>
    );
  }
  if (s.tipo === "sem_modelo") {
    return (
      <div className="bb-aviso border-2 border-borda bg-white">
        <IconeInfo />
        <span>Ainda não tenho um modelo de checklist que combine com o que você contou. O retrato da sua loja fica guardado.</span>
      </div>
    );
  }
  if (s.tipo === "lacuna") {
    const primeiro = s.faltando[0];
    const dado = (primeiro && DADO_ESSENCIAL[primeiro]) ?? "o fuso horário da loja";
    const c = s.campos;
    return (
      <div className="flex flex-col gap-3 rounded-[28px] border-2 border-dashed border-tracejado bg-white p-6">
        <Cabeca nome={s.template.nome} versao={s.template.versao} selo={<Selo tom="mel" icone={<IconeAlerta tamanho={16} />}>Falta um dado</Selo>} />
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-[140px_1fr]">
          <dt className="text-[14px] font-semibold text-suave">Praça</dt>
          <dd>{c.praca ?? <NaoInformado />}</dd>
          <dt className="text-[14px] font-semibold text-suave">Dias</dt>
          <dd>{c.dias ?? <NaoInformado />}</dd>
          <dt className="text-[14px] font-semibold text-suave">Horário</dt>
          <dd>{c.hora ? <><strong>{horaLegivel(c.hora)}</strong> no horário da loja</> : <NaoInformado />}</dd>
          <dt className="text-[14px] font-semibold text-suave">Quem faz</dt>
          <dd>{c.funcao ?? <NaoInformado />}</dd>
        </dl>
        <div className="bb-aviso bb-aviso-atencao"><IconeAlerta /><span>Faltou saber {dado}. Sem isso eu não sugiro horário.</span></div>
        <Link href="/conhecer-a-loja/retrato" className="bb-btn bb-btn-secundario self-start">Completar {dado}</Link>
      </div>
    );
  }
  if (s.tipo === "conflito") {
    return (
      <div className="flex flex-col gap-3 rounded-[28px] border-2 border-dashed border-tracejado bg-white p-6">
        <Cabeca nome={s.template.nome} versao={s.template.versao} selo={<Selo tom="neutro" icone={<IconeRelogio tamanho={16} />}>Em espera</Selo>} />
        <div className="bb-aviso bb-aviso-atencao"><IconeAlerta /><span>{s.pergunta}</span></div>
        {/* A conversa terminou: a resposta é a correção, no retrato, já na linha do caixa. */}
        <Link href="/conhecer-a-loja/retrato#horario_abertura_caixa" className="bb-btn bb-btn-secundario self-start">Corrigir o horário</Link>
      </div>
    );
  }
  return (
    <div className="bb-cartao flex flex-col gap-4">
      <Cabeca nome={s.template.nome} versao={s.template.versao} />
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-[140px_1fr]">
        <dt className="text-[14px] font-semibold text-suave">Praça</dt>
        <dd>{s.praca}</dd>
        <dt className="text-[14px] font-semibold text-suave">Dias</dt>
        <dd>{s.dias}</dd>
        <dt className="text-[14px] font-semibold text-suave">Horário</dt>
        <dd><strong>{horaLegivel(s.hora)}</strong> no horário da loja</dd>
        <dt className="text-[14px] font-semibold text-suave">Quem faz</dt>
        <dd>{s.funcao}</dd>
        <dt className="text-[14px] font-semibold text-suave">Motivo</dt>
        <dd className="rounded-2xl border-2 border-salvia-borda bg-salvia-fundo p-3">
          {s.motivo.texto}
          <span className="bb-legenda mt-1 block">{s.motivo.daCorrecao ? "Você corrigiu" : "Você disse"}: “{s.motivo.trecho}”</span>
        </dd>
      </dl>
      <p className="bb-legenda">Na próxima etapa você vai poder usar esta sugestão direto daqui. Até lá, ela fica guardada para consulta em Checklists.</p>
    </div>
  );
}
