"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { LinhaRetrato } from "@/lib/onboarding/retrato";
import type { Estado } from "@/lib/acao";
import { Dialogo } from "@/components/dialogo";
import { IconeAlerta, IconeLapis, IconeMenos, IconeRelogio, IconeSeta } from "@/components/icones";
import { aceitarMudanca, confirmarCorrecao, estaCerto, queroCorrigir, recusarMudanca } from "./actions";

// Uma linha do retrato: rótulo, valor e "Corrigir" (ou "Completar", quando não informado). "Mudança a confirmar" mostra o
// valor atual com o selo e abre a mesma folha já com o valor novo.
export function LinhaDoRetrato({ linha, primeira }: { linha: LinhaRetrato; primeira: boolean }) {
  const [aberto, setAberto] = useState(false);
  const rotuloAcao = linha.situacao === "nao_informado" ? "Completar" : "Corrigir";
  return (
    <li id={linha.item} className={`flex scroll-mt-24 flex-col gap-1 py-3 lg:flex-row lg:items-center lg:gap-4 ${primeira ? "" : "border-t-2 border-linha"}`}>
      <span className="text-[14px] font-semibold text-suave lg:w-[220px] lg:flex-none">{linha.rotulo}</span>
      <span className="flex min-w-0 flex-1 items-center justify-between gap-3">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          {linha.situacao === "nao_informado" ? (
            <span className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-linha px-3.5 text-[14px] font-semibold"><IconeMenos />Não informado</span>
          ) : (
            <span className="min-w-0 break-words">{linha.valor}</span>
          )}
          {linha.situacao === "mudanca" && (
            <span className="inline-flex h-9 items-center gap-1.5 rounded-full bg-mel-claro px-3.5 text-[14px] font-semibold text-mel-escuro">
              <IconeRelogio tamanho={16} />
              Mudança a confirmar
            </span>
          )}
        </span>
        <button type="button" className="bb-btn bb-btn-terciario bb-btn-aux shrink-0" aria-label={`${rotuloAcao} ${linha.rotulo.toLowerCase()}`} aria-haspopup="dialog" onClick={() => setAberto(true)}>
          <IconeLapis tamanho={18} />
          {rotuloAcao}
        </button>
      </span>
      <Dialogo aberto={aberto} aoFechar={() => setAberto(false)} titulo={`Corrigir: ${linha.rotulo.toLowerCase()}`} folha>
        <FolhaDeCorrecao linha={linha} fechar={() => setAberto(false)} />
      </Dialogo>
    </li>
  );
}

function FolhaDeCorrecao({ linha, fechar }: { linha: LinhaRetrato; fechar: () => void }) {
  const router = useRouter();
  const [texto, setTexto] = useState(linha.proposto ?? linha.valor ?? "");
  const [estado, setEstado] = useState<Estado>({});
  const [pendente, iniciar] = useTransition();
  const mudou = texto.trim() && texto.trim() !== (linha.valor ?? "");
  const confirmar = () =>
    iniciar(async () => {
      const r = linha.proposto && texto.trim() === linha.proposto ? await aceitarMudanca(linha.item) : await confirmarCorrecao(linha.item, texto);
      setEstado(r);
      if (r.ok) {
        fechar();
        router.refresh();
      }
    });
  const descartar = () =>
    iniciar(async () => {
      if (linha.proposto) await recusarMudanca(linha.item);
      fechar();
      router.refresh();
    });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`corrigir-${linha.item}`} className="text-[14px] font-semibold">Como é de verdade?</label>
        <input id={`corrigir-${linha.item}`} className="h-[52px] w-full rounded-xl border-2 border-campo bg-white px-4" value={texto} maxLength={200} onChange={(e) => setTexto(e.target.value)} aria-describedby={`ajuda-${linha.item}`} />
        <span id={`ajuda-${linha.item}`} className="bb-legenda">Escreva do seu jeito. Eu mostro como fica antes de mudar.</span>
      </div>
      {mudou && (
        <div role="status" className="flex flex-col gap-1 rounded-2xl border-2 border-borda bg-white p-4">
          <span className="text-[14px] font-semibold text-suave">{linha.rotulo}</span>
          <span className="flex flex-wrap items-center gap-2">
            <s className="text-suave">{linha.valor ?? "Não informado"}</s>
            <IconeSeta tamanho={16} />
            <strong>{texto.trim()}</strong>
          </span>
        </div>
      )}
      <p className="bb-legenda">Até você confirmar, continua valendo {linha.valor ?? "não informado"}.</p>
      {estado.erro && <p role="alert" className="flex items-center gap-1.5 text-[13px] font-semibold text-alerta"><IconeAlerta tamanho={16} />{estado.erro}</p>}
      <div className="flex flex-col gap-2">
        <button type="button" className="bb-btn bb-btn-principal" disabled={!mudou || pendente} onClick={confirmar}>Confirmar mudança</button>
        <button type="button" className="bb-btn bb-btn-terciario" disabled={pendente} onClick={descartar}>Cancelar</button>
      </div>
    </div>
  );
}

// Cartão final: "Entendi certo?". "Está certo" é a confirmação explícita (B9); "Quero corrigir" volta à conversa.
export function ConfirmacaoDoRetrato({ bloqueada }: { bloqueada: boolean }) {
  const [estado, setEstado] = useState<Estado>({});
  const [pendente, iniciar] = useTransition();
  return (
    <section className="bb-cartao flex flex-col gap-3" aria-labelledby="t-confirma">
      <h2 id="t-confirma" className="font-bold">Entendi certo? Se algo estiver diferente, é só me dizer.</h2>
      {bloqueada && <p className="bb-legenda">Antes, confirme ou cancele a mudança marcada acima.</p>}
      {estado.erro && <p role="alert" className="flex items-center gap-1.5 text-[13px] font-semibold text-alerta"><IconeAlerta tamanho={16} />{estado.erro}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" className="bb-btn bb-btn-principal" disabled={bloqueada || pendente} onClick={() => iniciar(async () => setEstado((await estaCerto()) ?? {}))}>
          Está certo
        </button>
        <form action={queroCorrigir}>
          <button type="submit" className="bb-btn bb-btn-secundario w-full" disabled={pendente}>Quero corrigir</button>
        </form>
      </div>
    </section>
  );
}
