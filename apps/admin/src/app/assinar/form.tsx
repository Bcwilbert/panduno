"use client";

import { useState } from "react";
import { documentoValido, emailValido, mascaraDocumento, mascaraTelefone, telefoneValido } from "@/lib/documentos";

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
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [documento, setDocumento] = useState("");
  // Mostra o erro do campo assim que a pessoa começa a digitar (e-mail) ou quando o número já tem o tamanho todo.
  const [tocado, setTocado] = useState({ email: false, whatsapp: false, documento: false });
  const erroEmail = email && !emailValido(email) ? "Confira o e-mail: precisa ter @ e terminar com algo como .com ou .com.br" : "";
  const erroWhats = whatsapp && (tocado.whatsapp || whatsapp.replace(/\D/g, "").length >= 11) && !telefoneValido(whatsapp) ? "Confira o número: DDD + celular, como (68) 99999-9999" : "";
  const digitosDoc = documento.replace(/\D/g, "").length;
  const erroDoc = documento && (tocado.documento || digitosDoc === 11 || digitosDoc === 14) && !documentoValido(documento) ? (digitosDoc <= 11 ? "CPF inválido" : "CNPJ inválido") : "";
  const dadosOk = emailValido(email) && telefoneValido(whatsapp) && documentoValido(documento);
  // Economia do plano com fidelidade frente ao plano sem fidelidade (mesmo intervalo), para o destaque.
  const semFidelidade = planos.find((p) => p.fidelidadeMeses === 0 && p.intervalo === "MONTH");
  const economia = (p: PlanoPublico) => (semFidelidade && p.intervalo === "MONTH" && p.precoCentavos < semFidelidade.precoCentavos ? semFidelidade.precoCentavos - p.precoCentavos : 0);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTocado({ email: true, whatsapp: true, documento: true });
    if (!dadosOk) {
      setErro("Confira os campos marcados em vermelho.");
      return;
    }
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
              className={`relative flex cursor-pointer flex-col rounded-[20px] border-2 p-5 transition ${
                p.destaque
                  ? `bg-gradient-to-b from-salvia-claro to-white shadow-lg lg:-my-3 lg:py-8 ${ativo ? "border-salvia-escuro ring-4 ring-salvia/40" : "border-salvia hover:border-salvia-escuro"}`
                  : `bg-white ${ativo ? "border-espresso shadow-sm" : "border-borda hover:border-espresso/40"}`
              }`}
            >
              {p.destaque && (
                <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-salvia-escuro px-4 py-1 text-xs font-bold uppercase tracking-wide text-white shadow">
                  ★ Mais escolhido{economia(p) > 0 ? " · melhor preço" : ""}
                </span>
              )}
              <input type="radio" name="plano" value={p.id} checked={ativo} onChange={() => setPlanoId(p.id)} className="sr-only" />
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl">{p.nome}</h2>
                {p.trialDias > 0 && <span className="rounded bg-salvia-claro text-salvia-escuro px-2 py-0.5 text-xs font-semibold">{p.trialDias} dias grátis</span>}
              </div>
              {p.descricao && <p className="mt-1 text-sm text-espresso/70">{p.descricao}</p>}
              <p className="mt-1 text-sm font-semibold text-espresso/80">{p.fidelidadeMeses > 0 ? `Fidelidade de ${p.fidelidadeMeses} meses` : "Sem fidelidade, cancele quando quiser"}</p>
              <p className="mt-4">
                <span className="font-titulo text-4xl font-semibold">{reais(p.precoCentavos)}</span>
                <span className="text-sm text-espresso/70"> {p.intervalo === "MONTH" ? "por mês" : "por ano"}</span>
              </p>
              {economia(p) > 0 && (
                <p className="mt-2 inline-flex w-fit rounded-lg bg-mel-claro px-2.5 py-1 text-sm font-semibold text-mel-escuro">
                  Economize {reais(economia(p))} por mês{p.fidelidadeMeses > 0 ? ` (${reais(economia(p) * p.fidelidadeMeses)} em ${p.fidelidadeMeses} meses)` : ""}
                </p>
              )}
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
              <span className={`mt-5 inline-flex justify-center rounded-lg px-3 py-2 text-sm font-semibold ${ativo ? (p.destaque ? "bg-salvia-escuro text-white" : "bg-espresso text-marfim") : p.destaque ? "border-2 border-salvia-escuro text-salvia-escuro" : "border border-espresso/25"}`}>
                {ativo ? "Plano selecionado" : "Escolher este plano"}
              </span>
            </label>
          );
        })}
      </fieldset>

      <div className="cartao grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <h2 className="text-lg sm:col-span-2 lg:col-span-3">Seus dados</h2>
        <label className="text-sm font-semibold">Nome do responsável<input name="nome" required autoComplete="name" className="campo mt-1" /></label>
        <label className="text-sm font-semibold">
          E-mail
          <input
            name="email" type="email" required autoComplete="email" inputMode="email" value={email}
            onChange={(e) => setEmail(e.target.value.replace(/\s/g, ""))}
            onBlur={() => setTocado((t) => ({ ...t, email: true }))}
            aria-invalid={!!erroEmail}
            className={`campo mt-1 ${erroEmail ? "border-alerta focus:border-alerta" : email && emailValido(email) ? "border-salvia" : ""}`}
          />
          {erroEmail && <span className="mt-1 block text-xs font-normal text-alerta">{erroEmail}</span>}
        </label>
        <label className="text-sm font-semibold">
          WhatsApp (com DDD)
          <input
            name="whatsapp" type="tel" required autoComplete="tel" inputMode="numeric" placeholder="(68) 99999-9999" value={whatsapp}
            onChange={(e) => setWhatsapp(mascaraTelefone(e.target.value))}
            onBlur={() => setTocado((t) => ({ ...t, whatsapp: true }))}
            aria-invalid={!!erroWhats}
            className={`campo mt-1 ${erroWhats ? "border-alerta focus:border-alerta" : telefoneValido(whatsapp) ? "border-salvia" : ""}`}
          />
          {erroWhats && <span className="mt-1 block text-xs font-normal text-alerta">{erroWhats}</span>}
        </label>
        <label className="text-sm font-semibold">Nome do restaurante<input name="restaurante" required className="campo mt-1" /></label>
        <label className="text-sm font-semibold">
          CPF / CNPJ <span className="font-normal text-espresso/60">(opcional)</span>
          <input
            name="cnpj" inputMode="numeric" placeholder="Só os números" value={documento}
            onChange={(e) => setDocumento(mascaraDocumento(e.target.value))}
            onBlur={() => setTocado((t) => ({ ...t, documento: true }))}
            aria-invalid={!!erroDoc}
            className={`campo mt-1 ${erroDoc ? "border-alerta focus:border-alerta" : documento && documentoValido(documento) ? "border-salvia" : ""}`}
          />
          {erroDoc && <span className="mt-1 block text-xs font-normal text-alerta">{erroDoc}</span>}
        </label>
        <div aria-hidden className="absolute -left-[9999px]"><label>Site<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
        <div className="space-y-3 sm:col-span-2 lg:col-span-3">
          <button className="btn-cta w-full bg-salvia-escuro hover:bg-salvia-escuro/90 sm:w-auto" disabled={enviando || (!!(email || whatsapp || documento) && !dadosOk)}>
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
