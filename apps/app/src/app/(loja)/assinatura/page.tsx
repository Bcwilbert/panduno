import { exigirAcaoNaPagina } from "@/lib/loja";
import { lerAssinatura } from "@/lib/loja/assinatura";
import { Pill } from "@/components/pill";

export const metadata = { title: "Minha assinatura" };

const dia = (d: Date | string | null | undefined) =>
  d ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" }).format(new Date(d)) : "—";
const reais = (c: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);

const STATUS: Record<string, { rotulo: string; tom: "verde" | "mel" | "vermelho" | "bege" }> = {
  TRIALING: { rotulo: "Em teste", tom: "mel" },
  ACTIVE: { rotulo: "Ativa", tom: "verde" },
  PAST_DUE: { rotulo: "Pagamento em atraso", tom: "vermelho" },
  CANCELED: { rotulo: "Cancelada", tom: "bege" },
  INCOMPLETE: { rotulo: "Incompleta", tom: "bege" },
};
const NOME_MULTA: Record<string, string> = { DESCONTO_MESES_RESTANTES: "Diferença do plano Mensal sobre os meses que faltam" };
const NOME_REEMBOLSO: Record<string, string> = { SEM_REEMBOLSO_PROPORCIONAL: "Sem devolução proporcional" };

export default async function AssinaturaPage() {
  const ctx = await exigirAcaoNaPagina("assinatura.ver");
  const a = await lerAssinatura(ctx);
  const status = a?.assinaturaStatus ? STATUS[a.assinaturaStatus] : null;
  const pol = a?.politica as Record<string, number | string> | null;
  return (
    <>
      <div>
        <h1 className="text-[28px]">Minha assinatura</h1>
        <p className="text-[15px] text-suave">Só para consulta. Mudanças de plano e de cartão passam pelo suporte por enquanto.</p>
      </div>
      {!a ? (
        <p className="cartao max-w-xl text-[15px]">Ainda não há dados da assinatura. Tente de novo em instantes.</p>
      ) : (
        <div className="grid max-w-3xl gap-4">
          <section className="cartao">
            <h2 className="mb-3 text-xl">Plano</h2>
            <dl className="grid gap-x-6 gap-y-3 text-[15px] sm:grid-cols-2">
              <div><dt className="text-sm text-suave">Plano</dt><dd className="font-semibold">{a.planoNome ?? "—"}</dd></div>
              <div><dt className="text-sm text-suave">Situação</dt><dd>{status ? <Pill tom={status.tom}>{status.rotulo}</Pill> : "—"}</dd></div>
              <div><dt className="text-sm text-suave">Fim do teste grátis</dt><dd className="font-semibold">{dia(a.trialFim)}</dd></div>
              <div><dt className="text-sm text-suave">Compromisso até</dt><dd className="font-semibold">{a.fidelidadeAte ? dia(a.fidelidadeAte) : "Sem permanência"}</dd></div>
            </dl>
          </section>

          <section className="cartao">
            <h2 className="mb-3 text-xl">Módulos</h2>
            {a.modulos.length === 0 ? (
              <p className="text-[15px] text-suave">Nenhum módulo liberado.</p>
            ) : (
              <ul className="divide-y-2 divide-linha">
                {a.modulos.map((m) => (
                  <li key={`${m.chave}-${m.origem}`} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                    <span className="font-semibold">{m.nome}</span>
                    <span className="flex items-center gap-2 text-sm text-suave">
                      {m.origem === "TRIAL" ? `Teste até ${dia(m.fim)}` : "Incluso no plano"}
                      <Pill tom={m.estado === "ATIVO" ? "verde" : "bege"}>{m.estado === "ATIVO" ? "Liberado" : m.estado === "EXPIRADO" ? "Expirado" : "Encerrado"}</Pill>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-sm text-suave">O aviso por WhatsApp vale no teste. Para mantê-lo depois, é preciso a sua escolha expressa; ela chega numa próxima versão.</p>
          </section>

          <section className="cartao">
            <h2 className="mb-1 text-xl">Condições aceitas</h2>
            {pol ? (
              <>
                <p className="mb-3 text-sm text-suave">Versão {String(pol.versao)} · aceita em {dia(a.politicaAceitaEm)}</p>
                <dl className="grid gap-x-6 gap-y-3 text-[15px] sm:grid-cols-2">
                  <div><dt className="text-sm text-suave">Saída antes do fim do compromisso</dt><dd>{NOME_MULTA[String(pol.multaModo)] ?? String(pol.multaModo)}, limitada a {String(pol.multaTetoPercentualRestante)}% das mensalidades restantes</dd></div>
                  <div><dt className="text-sm text-suave">Reembolso</dt><dd>{NOME_REEMBOLSO[String(pol.reembolso)] ?? String(pol.reembolso)}. Arrependimento em 7 dias vale pelo teste sem cobrança.</dd></div>
                  <div><dt className="text-sm text-suave">Aviso prévio</dt><dd>{String(pol.avisoPrevioDias)} dias</dd></div>
                  <div><dt className="text-sm text-suave">Dados depois do fim</dt><dd>Com aviso: {String(pol.retencaoComAvisoDias)} dias para consultar e exportar. Sem aviso: acesso encerrado na hora.</dd></div>
                  <div><dt className="text-sm text-suave">Dados de cobrança</dt><dd>Guardados por {String(pol.retencaoFiscalAnos)} anos (obrigação legal)</dd></div>
                </dl>
                {pol.mensalidadeReferenciaCentavos != null && <p className="mt-3 text-xs text-suave">Referência da multa: Mensal a {reais(Number(pol.mensalidadeReferenciaCentavos))}.</p>}
              </>
            ) : (
              <p className="text-[15px] text-suave">Nenhuma versão das condições registrada para esta assinatura.</p>
            )}
          </section>
        </div>
      )}
    </>
  );
}
