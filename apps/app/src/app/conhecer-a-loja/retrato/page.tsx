import Link from "next/link";
import { redirect } from "next/navigation";
import { exigirLoja } from "@/lib/loja";
import { situacaoOnboarding } from "@/lib/onboarding/conversa";
import { obterRetrato } from "@/lib/onboarding/retrato-servico";
import { IconeAlerta, IconeCheck } from "@/components/icones";
import { TopoDaConversa } from "../conversa";
import { ConfirmacaoDoRetrato, LinhaDoRetrato } from "./controles";

export const metadata = { title: "O retrato da sua loja" };
export const dynamic = "force-dynamic";

// A2: o retrato da loja (onboarding-ia, ticket 07). Vem antes de qualquer ponto de atenção ou sugestão (B9).
export default async function RetratoPage() {
  const ctx = await exigirLoja();
  const s = await situacaoOnboarding(ctx);
  if (!s.elegivel) redirect("/");
  const r = await obterRetrato(ctx);
  if (!r.confirmadoEm && !r.pronto) redirect("/conhecer-a-loja");
  return (
    <div className="bb-tela flex flex-col">
      <TopoDaConversa acao={r.confirmadoEm ? <Link href="/" className="bb-link">Início</Link> : <Link href="/" className="bb-btn bb-btn-secundario bb-btn-aux">Continuar depois</Link>} />
      <main className="mx-auto flex w-full max-w-[720px] flex-col gap-5 px-5 pb-10 pt-6">
        {r.parcial && !r.confirmadoEm && (
          <div role="status" className="bb-aviso bb-aviso-atencao">
            <IconeAlerta />
            <span>Paramos antes do fim. O que faltou aparece como <strong>não informado</strong>, e você pode completar depois.</span>
          </div>
        )}
        {r.confirmadoEm && (
          <div role="status" className="bb-aviso bb-aviso-feito">
            <IconeCheck tamanho={20} />
            <span>Retrato confirmado. Se algo mudar, corrija aqui: eu mostro como fica antes de mudar.</span>
          </div>
        )}
        <div className="flex flex-col gap-1">
          <h1 className="bb-titulo">O retrato da sua loja</h1>
          <p className="bb-apoio">Pelo que você me contou, a sua loja funciona assim. Confira cada parte antes de eu sugerir qualquer coisa.</p>
        </div>
        {r.blocos.map((b) => (
          <section key={b.assunto} className="bb-cartao" aria-labelledby={`t-${b.assunto}`}>
            <h2 id={`t-${b.assunto}`} className="mb-2 font-titulo text-[22px] font-medium leading-7">{b.nome}</h2>
            <ul className="flex flex-col">
              {b.linhas.map((l, i) => (
                <LinhaDoRetrato key={l.item} linha={l} primeira={i === 0} />
              ))}
            </ul>
          </section>
        ))}
        {!r.confirmadoEm ? (
          <ConfirmacaoDoRetrato bloqueada={r.mudancaPendente} />
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link href="/conhecer-a-loja/resultado" className="bb-btn bb-btn-principal">Ver o resultado</Link>
            <Link href="/checklists" className="bb-btn bb-btn-terciario">Ir para os checklists</Link>
          </div>
        )}
      </main>
    </div>
  );
}
