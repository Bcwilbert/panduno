import { cifraDisponivel } from "@/lib/cripto";
import { exigirDono } from "@/lib/sessao";
import { CHAVES_STRIPE, lerChaveStripe, modoDaChave, urlBase, type CampoStripe } from "@/lib/stripe";
import { BotaoTestar, FormChaves, type CampoInfo } from "./controles";

export const metadata = { title: "Pagamentos" };

const TEXTOS: Record<CampoStripe, Omit<CampoInfo, "campo" | "fim" | "origem">> = {
  publicavel: { rotulo: "Chave publicável", placeholder: "pk_test_...", ajuda: "Hoje não é usada (o checkout é hospedado pela Stripe)." },
  secreta: { rotulo: "Chave secreta", placeholder: "sk_test_... ou rk_test_...", ajuda: "Prefira uma chave restrita (rk_)." },
  webhook: { rotulo: "Segredo de assinatura do webhook", placeholder: "whsec_...", ajuda: "Vem do endpoint cadastrado na Stripe." },
};

export default async function PagamentosPage() {
  await exigirDono();
  const campos: CampoInfo[] = [];
  for (const campo of Object.keys(CHAVES_STRIPE) as CampoStripe[]) {
    const atual = await lerChaveStripe(campo);
    campos.push({ campo, ...TEXTOS[campo], fim: atual ? atual.valor.slice(-4) : null, origem: atual?.origem ?? null });
  }
  const secreta = await lerChaveStripe("secreta");
  const modo = secreta ? modoDaChave(secreta.valor) : null;
  const cifra = cifraDisponivel();

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl">Pagamentos (Stripe)</h1>

      <div className="cartao flex items-center gap-3">
        <span className="text-sm font-medium">Modo</span>
        {modo === "teste" && <span className="rounded bg-mel/60 px-2 py-0.5 text-xs font-semibold">TESTE</span>}
        {modo === "producao" && <span className="rounded bg-salvia/50 px-2 py-0.5 text-xs font-semibold">PRODUÇÃO</span>}
        {!modo && <span className="rounded bg-espresso/10 px-2 py-0.5 text-xs font-semibold">sem chave</span>}
        <span className="text-xs text-espresso/60">Definido pelo prefixo da chave secreta.</span>
      </div>

      {!cifra && (
        <p role="alert" className="cartao border-terracota text-sm text-terracota">
          A variável SETTINGS_ENCRYPTION_KEY não está configurada no servidor, então não dá para salvar chaves aqui.
          Gere uma com <code>openssl rand -base64 32</code>. Enquanto isso, valem as variáveis STRIPE_* do ambiente.
        </p>
      )}

      <FormChaves campos={campos} podeSalvar={cifra} />

      <div className="cartao space-y-3">
        <h2 className="text-lg">Conexão</h2>
        <BotaoTestar />
      </div>

      <div className="cartao space-y-2 text-sm text-espresso/80">
        <h2 className="text-lg text-espresso">Webhook</h2>
        <p>
          Na Stripe, cadastre um endpoint apontando para <code className="rounded bg-marfim px-1">{urlBase()}/api/stripe/webhook</code> com os
          eventos <code>checkout.session.completed</code>, <code>customer.subscription.created</code>, <code>customer.subscription.updated</code>,{" "}
          <code>customer.subscription.deleted</code>, <code>invoice.paid</code> e <code>invoice.payment_failed</code>. Cole aqui o segredo
          de assinatura (whsec_) que a Stripe mostrar.
        </p>
      </div>
    </div>
  );
}
