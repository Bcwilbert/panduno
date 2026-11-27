"use client";

import { useState } from "react";

export type PlanoPublico = {
  id: string;
  nome: string;
  slug: string;
  descricao: string | null;
  precoCentavos: number;
  intervalo: "MONTH" | "YEAR";
  trialDias: number;
  fidelidadeMeses: number;
  destaque: boolean;
  recursos: string[];
};

const reais = (c: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);

export function FormAssinar({ planos, inicial }: { planos: PlanoPublico[]; inicial: string }) {
  const [planoId, setPlanoId] = useState(inicial);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const escolhido = planos.find((p) => p.id === planoId)!;

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    const f = new FormData(e.currentTarget);
    try {
      const r = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planoId,
          nome: f.get("nome"),
          email: f.get("email"),
          whatsapp: f.get("whatsapp"),
          restaurante: f.get("restaurante"),
          cnpj: f.get("cnpj"),
          website: f.get("website"),
        }),
      });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; url?: string; erro?: string };
      if (!r.ok || !j.ok || !j.url) throw new Error(j.erro || "Não foi possível iniciar o pagamento.");
      window.location.href = j.url;
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível iniciar o pagamento.");
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-8">
      <fieldset className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <legend className="sr-only">Plano</legend>
        {planos.map((p) => {
          const ativo = p.id === planoId;
          return (
            <label
              key={p.id}
              className={`relative flex cursor-pointer flex-col rounded-[20px] border-2 bg-white p-5 transition ${ativo ? "border-espresso shadow-sm" : "border-borda hover:border-espresso/40"}`}
            >
              <input type="radio" name="plano" value={p.id} checked={ativo} onChange={() => setPlanoId(p.id)} className="sr-only" />
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl">{p.nome}</h2>
                {p.destaque && <span className="rounded bg-mel-claro text-mel-escuro px-2 py-0.5 text-xs font-semibold">Mais escolhido</span>}
                {p.trialDias > 0 && <span className="rounded bg-salvia-claro text-salvia-escuro px-2 py-0.5 text-xs font-semibold">{p.trialDias} dias grátis</span>}
              </div>
              {p.descricao && <p className="mt-1 text-sm text-espresso/70">{p.descricao}</p>}
              <p className="mt-1 text-sm font-semibold text-espresso/80">{p.fidelidadeMeses > 0 ? `Fidelidade de ${p.fidelidadeMeses} meses` : "Sem fidelidade, cancele quando quiser"}</p>
              <p className="mt-4">
                <span className="font-titulo text-4xl font-semibold">{reais(p.precoCentavos)}</span>
                <span className="text-sm text-espresso/70"> {p.intervalo === "MONTH" ? "por mês" : "por ano"}</span>
              </p>
              {p.trialDias > 0 && (
                <p className="mt-1 text-xs text-espresso/70">
                  Teste grátis por {p.trialDias} dias; depois {reais(p.precoCentavos)} {p.intervalo === "MONTH" ? "por mês" : "por ano"}, cobrado automaticamente
                  {p.fidelidadeMeses > 0 ? ` por ${p.fidelidadeMeses} meses (total de ${reais(p.precoCentavos * p.fidelidadeMeses)}).` : "."}
                </p>
              )}
              <ul className="mt-4 space-y-1.5 text-sm">
                {p.recursos.map((r) => (
                  <li key={r} className="flex gap-2"><span aria-hidden className="text-salvia">✓</span>{r}</li>
                ))}
              </ul>
              <span className={`mt-5 inline-flex justify-center rounded-lg px-3 py-2 text-sm font-semibold ${ativo ? "bg-espresso text-marfim" : "border border-espresso/25"}`}>
                {ativo ? "Plano selecionado" : "Escolher este plano"}
              </span>
            </label>
          );
        })}
      </fieldset>

      <div className="cartao grid max-w-3xl gap-4 sm:grid-cols-2">
        <h2 className="text-lg sm:col-span-2">Seus dados</h2>
        <label className="text-sm font-semibold">Nome do responsável<input name="nome" required autoComplete="name" className="campo mt-1" /></label>
        <label className="text-sm font-semibold">E-mail<input name="email" type="email" required autoComplete="email" className="campo mt-1" /></label>
        <label className="text-sm font-semibold">WhatsApp (com DDD)<input name="whatsapp" type="tel" required autoComplete="tel" placeholder="(11) 91234-5678" className="campo mt-1" /></label>
        <label className="text-sm font-semibold">Nome do restaurante<input name="restaurante" required className="campo mt-1" /></label>
        <label className="text-sm font-semibold sm:col-span-2">CNPJ <span className="font-normal text-espresso/60">(opcional)</span><input name="cnpj" inputMode="numeric" placeholder="00.000.000/0000-00" className="campo mt-1" /></label>
        <div aria-hidden className="absolute -left-[9999px]"><label>Site<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
        <div className="space-y-3 sm:col-span-2">
          <button className="btn-cta w-full sm:w-auto" disabled={enviando}>
            {enviando ? "Abrindo o pagamento..." : escolhido.trialDias > 0 ? `Começar ${escolhido.trialDias} dias grátis` : `Assinar ${escolhido.nome}`}
          </button>
          {erro && <p role="alert" className="text-sm text-alerta">{erro}</p>}
          <p className="text-xs text-espresso/60">
            Você será levado à página de pagamento da Stripe (cartão, Apple Pay ou Google Pay).
            {escolhido.trialDias > 0 && ` O cartão é pedido agora, mas a primeira cobrança só acontece depois dos ${escolhido.trialDias} dias.`}
            {escolhido.fidelidadeMeses > 0
              ? ` O plano ${escolhido.nome} tem fidelidade de ${escolhido.fidelidadeMeses} meses${escolhido.trialDias > 0 ? ", contados depois do teste grátis" : ""}. Cancelando no teste, nada é cobrado.`
              : " Você pode cancelar a qualquer momento."}
          </p>
        </div>
      </div>
    </form>
  );
}
