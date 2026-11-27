import Link from "next/link";
import { quando } from "@/lib/datas";
import type { ResumoStripe } from "@/lib/resumo-stripe";
import { IconeCheck } from "@/components/icones";
import { Pill } from "@/components/pill";

export function CartaoStripe({ r, grande = false, comBotao = false }: { r: ResumoStripe; grande?: boolean; comBotao?: boolean }) {
  const linhas: [string, React.ReactNode][] = [
    ["Modo", r.modo === "producao" ? "produção" : r.modo === "teste" ? "teste" : "—"],
    ["Último aviso recebido", r.ultimoAviso ? quando(r.ultimoAviso).replace(/^./, (c) => c.toLowerCase()) : "nenhum ainda"],
    ["Planos ligados à Stripe", `${r.planosLigados} de ${r.planosTotal}`],
  ];
  if (grande) linhas.push(["Avisos de pagamento (webhook)", r.webhookConfigurado ? "configurados" : "ainda não configurados"]);
  return (
    <section className={`cartao flex min-w-0 flex-col gap-3 !rounded-3xl ${grande ? "" : "flex-[1_1_340px]"}`}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-[22px]">Pagamentos pela Stripe</h2>
        {r.conectada ? <Pill tom="verde" className="pl-2"><IconeCheck />Conectada</Pill> : <Pill tom="mel">Não configurada</Pill>}
      </div>
      <dl className={`flex flex-col gap-1.5 text-[15px] ${grande ? "sm:grid sm:grid-cols-2 sm:gap-x-8" : ""}`}>
        {linhas.map(([k, v]) => (
          <div key={k}><dt className="inline font-semibold">{k}:</dt> <dd className="inline">{v}</dd></div>
        ))}
      </dl>
      {!r.conectada && <p className="text-[15px] text-suave">Sem a chave da Stripe, ninguém consegue assinar. O Dono cadastra as chaves na aba Pagamentos (Stripe).</p>}
      <p className="text-sm text-suave">Só o Dono altera chaves, modo de teste e avisos de pagamento. Os outros perfis veem este resumo.</p>
      {comBotao && (
        <div className="mt-auto pt-3">
          <Link href="/configuracoes/pagamentos" className="btn-sec">Abrir configuração da Stripe</Link>
        </div>
      )}
    </section>
  );
}
