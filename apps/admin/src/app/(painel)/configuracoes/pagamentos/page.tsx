import { cifraDisponivel } from "@/lib/cripto";
import { exigirAcesso } from "@/lib/sessao";
import { podeEditar } from "@/lib/permissoes";
import { resumoStripe } from "@/lib/resumo-stripe";
import { CHAVES_STRIPE, lerChaveStripe, urlBase, type CampoStripe } from "@/lib/stripe";
import { CartaoStripe } from "@/components/resumo-stripe";
import { BotaoTestar, FormChaves, type CampoInfo } from "./controles";

export const metadata = { title: "Pagamentos" };

const TEXTOS: Record<CampoStripe, Omit<CampoInfo, "campo" | "fim" | "origem">> = {
  publicavel: { rotulo: "Chave publicável", placeholder: "pk_test_...", ajuda: "Hoje não é usada (o checkout é hospedado pela Stripe)." },
  secreta: { rotulo: "Chave secreta", placeholder: "sk_test_... ou rk_test_...", ajuda: "Prefira uma chave restrita (rk_)." },
  webhook: { rotulo: "Segredo de assinatura do webhook", placeholder: "whsec_...", ajuda: "Vem do endpoint cadastrado na Stripe." },
};

export default async function PagamentosPage() {
  const eu = await exigirAcesso("pagamentos");
  const resumo = await resumoStripe();
  if (!podeEditar(eu.role, "pagamentos")) return <CartaoStripe r={resumo} grande />;

  const campos: CampoInfo[] = [];
  for (const campo of Object.keys(CHAVES_STRIPE) as CampoStripe[]) {
    const atual = await lerChaveStripe(campo);
    campos.push({ campo, ...TEXTOS[campo], fim: atual ? atual.valor.slice(-4) : null, origem: atual?.origem ?? null });
  }
  const cifra = cifraDisponivel();

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <CartaoStripe r={resumo} grande />

      {!cifra && (
        <p role="alert" className="cartao !border-alerta-borda !bg-alerta-claro text-[15px] text-alerta">
          A variável SETTINGS_ENCRYPTION_KEY não está configurada no servidor, então não dá para salvar chaves aqui.
          Gere uma com <code>openssl rand -base64 32</code>. Enquanto isso, valem as variáveis STRIPE_* do ambiente.
        </p>
      )}

      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-[22px]">Chaves da Stripe</h2>
          <p className="text-sm text-suave">Ficam guardadas cifradas. O modo (teste ou produção) é definido pelo prefixo da chave secreta.</p>
        </div>
        <FormChaves campos={campos} podeSalvar={cifra} />
      </section>

      <section className="cartao flex flex-col gap-3 !rounded-3xl">
        <h2 className="text-[22px]">Testar conexão</h2>
        <p className="text-sm text-suave">Faz uma leitura simples na Stripe com a chave salva, para confirmar que ela funciona.</p>
        <BotaoTestar />
      </section>

      <details className="cartao !rounded-3xl text-[15px]">
        <summary className="cursor-pointer font-titulo text-[22px] font-semibold">Detalhes técnicos</summary>
        <div className="mt-3 space-y-2 text-suave">
          <p>
            Na Stripe, cadastre um endpoint de webhook apontando para{" "}
            <code className="rounded bg-marfim px-1 text-espresso">{urlBase()}/api/stripe/webhook</code> com estes eventos:
          </p>
          <ul className="list-inside list-disc font-mono text-[13px] text-espresso">
            {["checkout.session.completed", "checkout.session.async_payment_succeeded", "customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted", "invoice.paid", "invoice.payment_failed"].map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
          <p>Cole no campo acima o segredo de assinatura (whsec_) que a Stripe mostrar ao criar o endpoint.</p>
        </div>
      </details>
    </div>
  );
}
