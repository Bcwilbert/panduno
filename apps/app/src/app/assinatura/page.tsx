import Link from "next/link";
import { exigirAcessoAssinatura } from "@/lib/loja";
import { lojasDaPessoa } from "@/lib/contexto";
import { lerAssinatura } from "@/lib/loja/assinatura";
import { CascaLoja } from "@/components/casca-loja";
import { IconeSetaDireita, IconeSuporte } from "@/components/icones";
import { Logo } from "@/components/panda";
import { Sair } from "@/components/sair";
import { BotaoSuporte, SuporteProvider } from "@/components/suporte";

export const metadata = { title: "Minha assinatura" };
export const dynamic = "force-dynamic";

type Assinatura = NonNullable<Awaited<ReturnType<typeof lerAssinatura>>>;

const dia = (d: Date | string | null | undefined) =>
  d ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" }).format(new Date(d)) : "—";

const STATUS: Record<string, string> = {
  TRIALING: "Em teste grátis",
  ACTIVE: "Ativa",
  PAST_DUE: "Pagamento em atraso",
  CANCELED: "Cancelada",
  INCOMPLETE: "Incompleta",
};
const DIA_MS = 86_400_000;

export default async function AssinaturaPage() {
  const acesso = await exigirAcessoAssinatura();
  const base = acesso.modo === "loja" ? acesso.ctx : acesso;
  const [a, lojas] = await Promise.all([lerAssinatura({ tenantId: base.tenantId, ator: base.ator }), lojasDaPessoa(base.ator.identityId)]);
  const varias = lojas.length > 1;
  const corpo = <Corpo a={a} nomeLoja={base.nomeLoja} varias={varias} pausada={acesso.modo === "pausada"} agora={new Date()} />;

  if (acesso.modo === "loja") return <CascaLoja ctx={acesso.ctx} varias={varias}>{corpo}</CascaLoja>;
  // Loja pausada: layout simples, sem a navegação da loja. Esta é a única página da loja que o titular alcança nesse estado.
  return (
    <SuporteProvider nomeLoja={base.nomeLoja}>
    <div className="min-h-screen bg-creme">
      <header className="mx-auto flex w-full max-w-[1120px] items-center justify-between gap-3 px-5 pt-4 lg:px-10 lg:pt-6">
        <Logo className="-ml-1.5" />
        <Link href="/preparando" className="link-texto">Voltar</Link>
      </header>
      <main className="mx-auto flex w-full max-w-[640px] flex-col gap-4 px-5 pb-10 pt-3 lg:max-w-[1120px] lg:gap-6 lg:px-10 lg:pt-6">{corpo}</main>
    </div>
    </SuporteProvider>
  );
}

function Corpo({ a, nomeLoja, varias, pausada, agora }: { a: Assinatura | null; nomeLoja: string; varias: boolean; pausada: boolean; agora: Date }) {
  return (
    <>
      <div className="flex flex-col gap-0.5">
        <h1 className="titulo-pagina">Minha assinatura</h1>
        <p className="text-suave">
          {pausada ? "A loja está pausada. Aqui é só para consultar; para reativar, fale com o suporte." : "Aqui é só para consultar. Para mudar algo, fale com o suporte."}
        </p>
      </div>
      {!a ? (
        <p className="cartao text-[15px]">Ainda não há dados da assinatura. Tente de novo em instantes.</p>
      ) : (
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
          <div className="flex min-w-0 flex-col gap-4 lg:flex-1">
            <CartaoPlano a={a} agora={agora} />
            <ResumoCobranca a={a} nomeLoja={nomeLoja} />
            <Modulos a={a} />
          </div>
          <div className="flex flex-col gap-4 lg:w-[360px] lg:flex-none">
            <Regras a={a} />
            <BlocoSuporte />
          </div>
        </div>
      )}
      {!a && <BlocoSuporte />}
      <div className={`flex flex-col rounded-[20px] border-2 border-borda bg-white px-[18px] lg:max-w-[360px] ${pausada ? "" : "lg:hidden"}`}>
        {pausada && (
          <Link href="/preparando" className="flex min-h-[52px] items-center justify-between gap-3 border-b-2 border-linha font-semibold">
            Voltar<IconeSetaDireita className="text-suave" />
          </Link>
        )}
        {varias && (
          <Link href="/lojas" className="flex min-h-[52px] items-center justify-between gap-3 border-b-2 border-linha font-semibold">
            Trocar de loja<IconeSetaDireita className="text-suave" />
          </Link>
        )}
        <Sair className="flex min-h-[52px] items-center text-left font-semibold text-alerta">Sair da conta</Sair>
      </div>
    </>
  );
}

function CartaoPlano({ a, agora }: { a: Assinatura; agora: Date }) {
  const emTeste = a.assinaturaStatus === "TRIALING" && !!a.trialFim;
  const nomePlano = a.planoNome ? (/^(plano|loja modelo)\b/i.test(a.planoNome) ? a.planoNome : `Plano ${a.planoNome}`) : "Plano";
  const faltam = emTeste ? Math.max(0, Math.ceil((new Date(a.trialFim!).getTime() - agora.getTime()) / DIA_MS)) : 0;
  // O início do teste vem do direito de módulo em teste (TRIAL); sem ele não dá para desenhar a barra com honestidade.
  const inicios = a.modulos.filter((m) => m.origem === "TRIAL").map((m) => new Date(m.inicio).getTime());
  const inicio = inicios.length ? Math.min(...inicios) : null;
  const total = emTeste && inicio ? Math.max(1, Math.round((new Date(a.trialFim!).getTime() - inicio) / DIA_MS)) : null;
  const progresso = total ? Math.min(100, Math.max(4, ((total - faltam) / total) * 100)) : null;
  const compromisso = a.fidelidadeAte ? `Compromisso até ${dia(a.fidelidadeAte)}.` : "Sem compromisso de permanência.";
  return (
    <section className="flex flex-col gap-2.5 rounded-3xl bg-espresso p-[22px] text-marfim lg:px-[26px] lg:py-6">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="text-2xl lg:text-[26px]">{nomePlano}</h2>
        {a.assinaturaStatus && <span className="rounded-full bg-mel px-3 py-1 text-[13px] font-bold text-espresso lg:px-3.5 lg:text-sm">{STATUS[a.assinaturaStatus] ?? a.assinaturaStatus}</span>}
      </div>
      <p>{compromisso}</p>
      {emTeste && (
        <div className="mt-1 flex flex-col gap-2 border-t-2 border-menu pt-3.5 lg:pt-4">
          <span className="font-semibold">{faltam === 0 ? "Teste grátis: termina hoje" : `Teste grátis: ${faltam === 1 ? "falta 1 dia" : `faltam ${faltam} dias`}`}</span>
          {progresso !== null && (
            <div role="img" aria-label={`Teste grátis: ${total! - faltam} de ${total} dias`} className="flex h-2.5 overflow-hidden rounded-[5px] bg-menu">
              <span className="rounded-[5px] bg-mel" style={{ width: `${progresso}%` }} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function ResumoCobranca({ a, nomeLoja }: { a: Assinatura; nomeLoja: string }) {
  // Sem preço nem cartão na projeção do produto: essas linhas não aparecem em vez de mostrar valor inventado.
  const linhas: [string, string][] = [];
  if (a.assinaturaStatus === "TRIALING" && a.trialFim) linhas.push(["Primeira cobrança", dia(a.trialFim)]);
  linhas.push(["Fidelidade até", a.fidelidadeAte ? dia(a.fidelidadeAte) : "Sem permanência"]);
  linhas.push(["Loja", nomeLoja]);
  return (
    <section className="flex flex-col rounded-[20px] border-2 border-borda bg-white px-[18px] py-1 lg:px-[22px]">
      {linhas.map(([k, v]) => (
        <div key={k} className="flex min-h-12 items-center justify-between gap-3 border-b-2 border-linha last:border-b-0 lg:min-h-[52px]">
          <span className="text-suave">{k}</span>
          <span className="text-right font-semibold tabular-nums">{v}</span>
        </div>
      ))}
    </section>
  );
}

function Modulos({ a }: { a: Assinatura }) {
  return (
    <section className="rounded-[20px] border-2 border-borda bg-white px-[18px] py-4 lg:px-[22px]">
      <h2 className="mb-2 text-xl">O que está incluso</h2>
      {a.modulos.length === 0 ? (
        <p className="text-[15px] text-suave">Nenhum módulo liberado.</p>
      ) : (
        <ul className="divide-y-2 divide-linha">
          {a.modulos.map((m) => (
            <li key={`${m.chave}-${m.origem}`} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="font-semibold">{m.nome}</span>
              <span className="flex items-center gap-2 text-sm text-suave">
                {m.origem === "TRIAL" ? `Teste até ${dia(m.fim)}` : m.origem === "MODELO" ? "Cortesia da loja modelo" : "Incluso no plano"}
                <span className={`pill ${m.estado === "ATIVO" ? "pill-verde" : "pill-bege"}`}>{m.estado === "ATIVO" ? "Liberado" : m.estado === "EXPIRADO" ? "Expirado" : "Encerrado"}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-sm text-suave">O aviso por WhatsApp vale no teste. Para mantê-lo depois, é preciso a sua escolha expressa; ela chega numa próxima versão.</p>
    </section>
  );
}

const num = (v: unknown) => (typeof v === "number" ? v : Number(v));

// Linguagem simples, montada só com os valores da política gravada na assinatura: se o valor muda, o texto muda junto.
function regrasDaPolitica(pol: Record<string, unknown>, fidelidadeAte: Date | null): { titulo: string; texto: string }[] {
  const regras: { titulo: string; texto: string }[] = [];
  regras.push({
    titulo: "Cancelar",
    texto: `avise com ${num(pol.avisoPrevioDias)} dias de antecedência. Depois que a assinatura termina, você tem ${num(pol.retencaoComAvisoDias)} dias para consultar e exportar os dados.`,
  });
  if (fidelidadeAte) {
    regras.push({
      titulo: "Sair antes da fidelidade",
      texto:
        pol.multaModo === "DESCONTO_MESES_RESTANTES"
          ? `há multa. É a diferença do plano Mensal sobre os meses que faltam, limitada a ${num(pol.multaTetoPercentualRestante)}% do que falta pagar.`
          : `há multa, nas condições da versão ${String(pol.versao)} da política que você aceitou.`,
    });
  }
  regras.push({
    titulo: "Reembolso",
    texto:
      pol.reembolso === "SEM_REEMBOLSO_PROPORCIONAL"
        ? "sem devolução proporcional. O arrependimento em até 7 dias vale pelo teste, sem cobrança."
        : `conforme a versão ${String(pol.versao)} da política que você aceitou.`,
  });
  regras.push({ titulo: "Saída sem aviso", texto: "o acesso é encerrado na hora." });
  regras.push({ titulo: "Dados de cobrança", texto: `ficam guardados por ${num(pol.retencaoFiscalAnos)} anos, por obrigação legal.` });
  return regras;
}

function Regras({ a }: { a: Assinatura }) {
  const pol = a.politica;
  return (
    <section className="flex flex-col gap-3 rounded-[20px] border-2 border-borda bg-white p-[18px] lg:p-[22px]">
      <h2 className="text-xl">Regras do seu plano</h2>
      {pol ? (
        <>
          <div className="flex flex-col gap-2.5 text-[15px]">
            {regrasDaPolitica(pol, a.fidelidadeAte).map((r) => (
              <p key={r.titulo}><strong>{r.titulo}:</strong> {r.texto}</p>
            ))}
          </div>
          <p className="text-sm text-suave">Versão {String(pol.versao)} da política, aceita em {dia(a.politicaAceitaEm)}.</p>
        </>
      ) : (
        <p className="text-[15px] text-suave">Nenhuma versão das condições registrada para esta assinatura.</p>
      )}
    </section>
  );
}

function BlocoSuporte() {
  return (
    <div className="flex flex-col gap-2.5 lg:rounded-[20px] lg:bg-linha lg:p-[18px]">
      <p className="text-[15px] text-suave lg:text-espresso">Mudar de plano, trocar o cartão ou cancelar: por enquanto é pelo suporte.</p>
      <BotaoSuporte className="btn-sec !h-[54px] !text-[17px]"><IconeSuporte tamanho={20} />Falar com o suporte</BotaoSuporte>
    </div>
  );
}
