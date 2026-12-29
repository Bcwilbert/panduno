import { Suspense } from "react";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { formatarReaisCompacto, formatarDia, precoPorExtenso, rotuloStatus, valorMensal } from "@/lib/assinaturas";
import { diasEntre, formatarHora, haQuantosDias, inicioDoDia, PERIODOS } from "@/lib/datas";
import { podeVer } from "@/lib/permissoes";
import { exigirSessao } from "@/lib/sessao";
import { getModo, lerChaveStripe } from "@/lib/stripe";
import { Cabecalho } from "@/components/cabecalho";
import { IconeAlerta, IconeCalendario, IconeCheck, IconeRelogio } from "@/components/icones";
import { Pill } from "@/components/pill";
import { ResumoProdutos, ResumoProdutosCarregando } from "@/components/resumo-produtos";
import { SeletorPeriodo } from "@/components/seletor-periodo";

export const metadata = { title: "Painel" };

const DIA_MS = 24 * 60 * 60 * 1000;
const MAX_ACOES = 6;
// Loja modelo não tem cobrança: fica fora de MRR, contadores, atrasos e conversão.
const REAL = { client: { modelo: false } };

type Acao = { chave: string; tom: "vermelho" | "mel" | "verde"; titulo: string; detalhe: string; href: string; rotuloLink: string };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const eu = await exigirSessao();
  const { periodo: p } = await searchParams;
  const dias = (PERIODOS as readonly number[]).includes(Number(p)) ? Number(p) : 30;
  const agora = new Date();
  const desde = new Date(agora.getTime() - dias * DIA_MS);
  const hoje = inicioDoDia(agora);
  const amanha = new Date(hoje.getTime() + DIA_MS);
  const verLeads = podeVer(eu.role, "leads");
  const verPagamentos = podeVer(eu.role, "pagamentos");

  const [ativasMrr, novasMrr, ativas, ativasNovas, emAtraso, recentes, secreta, modo] = await Promise.all([
    prisma.subscription.findMany({ where: { ...REAL, status: "ACTIVE" }, select: { plan: { select: { precoCentavos: true, intervalo: true } } } }),
    prisma.subscription.findMany({ where: { ...REAL, status: "ACTIVE", createdAt: { gte: desde } }, select: { plan: { select: { precoCentavos: true, intervalo: true } } } }),
    prisma.subscription.count({ where: { ...REAL, status: { in: ["ACTIVE", "TRIALING"] } } }),
    prisma.subscription.count({ where: { ...REAL, status: { in: ["ACTIVE", "TRIALING"] }, createdAt: { gte: desde } } }),
    prisma.subscription.findMany({ where: { ...REAL, status: "PAST_DUE" }, orderBy: { updatedAt: "asc" }, include: { client: { select: { id: true, nome: true } }, plan: { select: { nome: true } } } }),
    prisma.subscription.findMany({ where: REAL, orderBy: { createdAt: "desc" }, take: 5, include: { client: { select: { id: true, nome: true } }, plan: true } }),
    lerChaveStripe("secreta"),
    getModo(),
  ]);

  const mrr = (l: typeof ativasMrr) => Math.round(l.reduce((t, s) => t + valorMensal(s.plan.precoCentavos, s.plan.intervalo), 0));

  const leads = verLeads
    ? await Promise.all([
        prisma.lead.count({ where: { createdAt: { gte: desde } } }),
        prisma.lead.count({ where: { createdAt: { gte: desde }, status: "NOVO" } }),
        prisma.lead.count({ where: { createdAt: { gte: desde }, status: { in: ["DEMO_FEITA", "CONVERTIDO"] } } }),
        prisma.lead.findMany({ where: { status: "NOVO", createdAt: { lt: new Date(agora.getTime() - 2 * DIA_MS) } }, orderBy: { createdAt: "asc" }, take: MAX_ACOES }),
        prisma.lead.findMany({ where: { status: "DEMO_MARCADA", demoEm: { gte: hoje, lt: amanha } }, orderBy: { demoEm: "asc" }, take: MAX_ACOES }),
        prisma.lead.count({ where: { createdAt: { gte: desde }, status: "CONVERTIDO" } }),
      ])
    : null;
  const assinaturasNovas = await prisma.subscription.count({ where: { ...REAL, createdAt: { gte: desde }, status: { not: "INCOMPLETE" } } });

  // Precisa de ação hoje, por urgência: dinheiro que falhou, demo que acontece hoje, lead esquecido.
  const acoes: Acao[] = [
    ...emAtraso.map<Acao>((s) => ({
      chave: `s${s.id}`,
      tom: "vermelho",
      titulo: "Pagamento falhou",
      detalhe: `${s.client.nome} · ${s.plan.nome} · ${haQuantosDias(s.updatedAt, agora)}`,
      href: `/clientes/${s.client.id}`,
      rotuloLink: "Ver assinatura",
    })),
    ...(leads?.[4] ?? []).map<Acao>((l) => ({
      chave: `d${l.id}`,
      tom: "verde",
      titulo: `Demonstração hoje às ${formatarHora(l.demoEm!)}`,
      detalhe: l.restaurante || l.nome,
      href: `/leads?q=${encodeURIComponent(l.restaurante || l.whatsapp)}`,
      rotuloLink: "Abrir lead",
    })),
    ...(leads?.[3] ?? []).map<Acao>((l) => ({
      chave: `l${l.id}`,
      tom: "mel",
      titulo: `Lead sem contato há ${diasEntre(agora, l.createdAt)} dias`,
      detalhe: [l.restaurante, l.nome].filter(Boolean).join(" · "),
      href: `/leads?q=${encodeURIComponent(l.restaurante || l.whatsapp)}`,
      rotuloLink: "Abrir lead",
    })),
  ];
  const visiveis = acoes.slice(0, MAX_ACOES);
  const restantes = acoes.length - visiveis.length;

  const [leadsPeriodo, semContato, demos] = leads ? [leads[0], leads[1], leads[2]] : [0, 0, 0];
  const base = Math.max(leadsPeriodo, demos, assinaturasNovas, 1);
  const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);
  // A taxa usa só os leads do período que viraram cliente; assinatura que entrou sem lead (direto pelo /assinar) não infla a conversa.
  const convertidos = leads ? leads[5] : 0;
  const decada = leadsPeriodo > 0 ? Math.round((convertidos / leadsPeriodo) * 10) : 0;
  const frase =
    leadsPeriodo === 0
      ? "Ainda sem dados no período."
      : decada === 0
        ? convertidos > 0
          ? "De cada 10 leads, menos de 1 vira assinatura."
          : "Nenhum lead do período virou assinatura ainda."
        : `De cada 10 leads, ${decada} ${decada === 1 ? "vira" : "viram"} assinatura.`;

  const etapas = [
    { rotulo: "Leads recebidos", n: leadsPeriodo, extra: null as string | null, cor: "#A8B795" },
    { rotulo: "Demonstrações feitas", n: demos, extra: leadsPeriodo ? `${pct(demos, leadsPeriodo)}% dos leads` : null, cor: "#677B4A" },
    { rotulo: "Assinaturas novas", n: assinaturasNovas, extra: demos ? `${pct(assinaturasNovas, demos)}% das demonstrações` : null, cor: "#3C4B27" },
  ];

  const emAtrasoN = emAtraso.length;
  const mrrNovo = mrr(novasMrr);

  return (
    <>
      <Cabecalho titulo="Painel" subtitulo="Produtos, leads, clientes e assinaturas do Panduno">
        {secreta ? (
          <>
            <Pill tom="verde" className="h-8 pl-2"><IconeCheck />Stripe conectada</Pill>
            {modo === "teste" && <Pill tom="mel" className="h-8">Modo teste</Pill>}
          </>
        ) : verPagamentos ? (
          <Link href="/configuracoes/pagamentos" className="pill pill-mel h-8 underline">Stripe não configurada</Link>
        ) : (
          <Pill tom="mel" className="h-8">Stripe não configurada</Pill>
        )}
      </Cabecalho>

      <Suspense fallback={<ResumoProdutosCarregando />}>
        <ResumoProdutos verPessoas={verLeads} />
      </Suspense>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2 className="text-[26px] leading-[1.1]">{verLeads ? "Leads e assinaturas" : "Assinaturas"}</h2>
        <SeletorPeriodo atual={dias} />
      </div>

      <section aria-label="Números do período" className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr))]">
        <div className="cartao flex flex-col gap-1.5 !p-5 !rounded-[20px]">
          <span className="text-sm font-semibold text-suave">Receita recorrente por mês</span>
          <span className="font-titulo text-[40px] font-semibold leading-[1.1]">{formatarReaisCompacto(mrr(ativasMrr))}</span>
          <span className="text-sm font-semibold text-[#4f6234]">+ {formatarReaisCompacto(mrrNovo)} em {dias} dias</span>
        </div>
        <div className="cartao flex flex-col gap-1.5 !p-5">
          <span className="text-sm font-semibold text-suave">Assinaturas ativas</span>
          <span className="font-titulo text-[40px] font-semibold leading-[1.1]">{ativas}</span>
          <span className="text-sm font-semibold text-[#4f6234]">+ {ativasNovas} em {dias} dias</span>
        </div>
        {verLeads && (
          <div className="cartao flex flex-col gap-1.5 !p-5">
            <span className="text-sm font-semibold text-suave">Novos leads</span>
            <span className="font-titulo text-[40px] font-semibold leading-[1.1]">{leadsPeriodo}</span>
            <span className="text-sm text-suave">{semContato === 0 ? "todos já foram contatados" : `${semContato} ainda sem contato`}</span>
          </div>
        )}
        <div className={`flex flex-col gap-1.5 rounded-[20px] border-2 p-5 ${emAtrasoN > 0 ? "border-alerta-borda bg-alerta-claro" : "border-borda bg-white"}`}>
          <span className={`text-sm font-semibold ${emAtrasoN > 0 ? "text-alerta" : "text-suave"}`}>Pagamentos com falha</span>
          <span className={`font-titulo text-[40px] font-semibold leading-[1.1] ${emAtrasoN > 0 ? "text-alerta" : ""}`}>{emAtrasoN}</span>
          {emAtrasoN > 0 ? (
            <Link href="/assinaturas?status=PAST_DUE" className="text-sm font-semibold text-alerta underline">Ver assinaturas em atraso</Link>
          ) : (
            <span className="text-sm text-suave">nenhuma assinatura em atraso</span>
          )}
        </div>
      </section>

      <div className="flex flex-wrap gap-5">
        {verLeads && (
          <section className="cartao flex min-w-0 flex-[1_1_380px] flex-col gap-[18px] !rounded-3xl">
            <div className="flex flex-col gap-0.5">
              <h2 className="text-[22px]">Do interesse à assinatura</h2>
              <p className="text-sm text-suave">Últimos {dias} dias</p>
            </div>
            <div className="flex flex-col gap-3.5">
              {etapas.map((e) => (
                <div key={e.rotulo} className="flex flex-col gap-1.5">
                  <div className="flex justify-between gap-3">
                    <span className="font-semibold">
                      {e.rotulo}
                      {e.extra && <span className="font-normal text-suave"> · {e.extra}</span>}
                    </span>
                    <span className="font-bold tabular-nums">{e.n}</span>
                  </div>
                  <span aria-hidden="true" className="block h-[26px] rounded-lg" style={{ width: `${Math.max(e.n > 0 ? 3 : 0, (e.n / base) * 100)}%`, background: e.cor }} />
                </div>
              ))}
            </div>
            <p className="border-t-2 border-linha pt-3.5 text-[15px]">{frase}</p>
          </section>
        )}

        <section className="cartao flex min-w-0 flex-[1_1_420px] flex-col gap-3.5 !rounded-3xl">
          <h2 className="text-[22px]">Precisa de ação hoje</h2>
          {visiveis.length === 0 ? (
            <p className="py-6 text-[15px] text-suave">Nada pendente hoje. Pagamentos em dia e nenhum lead esperando resposta.</p>
          ) : (
            <ul>
              {visiveis.map((a) => (
                <li key={a.chave} className="flex items-center gap-3.5 border-b-2 border-linha py-3 last:border-b-0">
                  <span
                    aria-hidden="true"
                    className={`flex h-10 w-10 flex-none items-center justify-center rounded-full ${
                      a.tom === "vermelho" ? "bg-alerta-fundo text-alerta" : a.tom === "mel" ? "bg-mel-claro text-mel-escuro" : "bg-salvia-claro text-salvia-escuro"
                    }`}
                  >
                    {a.tom === "vermelho" ? <IconeAlerta /> : a.tom === "mel" ? <IconeRelogio /> : <IconeCalendario />}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{a.titulo}</span>
                    <span className="truncate text-sm text-suave">{a.detalhe}</span>
                  </div>
                  <Link href={a.href} className="link-forte whitespace-nowrap text-[15px]">{a.rotuloLink}</Link>
                </li>
              ))}
            </ul>
          )}
          {restantes > 0 && <p className="text-sm text-suave">e mais {restantes} {restantes === 1 ? "pendência" : "pendências"} além destas.</p>}
        </section>
      </div>

      <section className="cartao flex flex-col gap-3 !rounded-3xl">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h2 className="text-[22px]">Últimas assinaturas</h2>
          <Link href="/assinaturas" className="link-forte text-[15px]">Ver todas as assinaturas</Link>
        </div>
        {recentes.length === 0 ? (
          <p className="py-6 text-[15px] text-suave">Nenhuma assinatura ainda. Elas aparecem aqui quando alguém assina em /assinar.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="tabela">
              <thead>
                <tr><th>Cliente</th><th>Plano</th><th>Valor</th><th>Situação</th><th>Início</th></tr>
              </thead>
              <tbody>
                {recentes.map((s) => {
                  const st = rotuloStatus(s.status);
                  return (
                    <tr key={s.id}>
                      <td className="font-semibold"><Link href={`/clientes/${s.client.id}`} className="hover:underline">{s.client.nome}</Link></td>
                      <td>{s.plan.nome}</td>
                      <td>{precoPorExtenso(s.plan.precoCentavos, s.plan.intervalo)}</td>
                      <td><Pill tom={st.tom}>{st.rotulo}</Pill></td>
                      <td>{formatarDia(s.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
