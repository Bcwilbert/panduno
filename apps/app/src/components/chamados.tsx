"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { marcarLidoAction } from "@/app/chamados/actions";
import { CampoPrints, enviarMultipart, usePrints } from "@/components/anexador";
import { Dialogo } from "@/components/dialogo";
import { MAX_TEXTO } from "@/lib/chamados/regras";

// Marca o chamado como lido assim que a pessoa abre a conversa. O ponto "resposta nova" some ao recarregar a tela.
export function MarcarLido({ id }: { id: string }) {
  useEffect(() => {
    void marcarLidoAction(id);
  }, [id]);
  return null;
}

export type AnexoVisivel = { id: string; largura: number; altura: number };

// Miniaturas de prints; tocar abre a imagem inteira num diálogo.
export function Prints({ anexos }: { anexos: AnexoVisivel[] }) {
  const [aberto, setAberto] = useState<number | null>(null);
  if (anexos.length === 0) return null;
  const atual = aberto === null ? null : anexos[aberto];
  return (
    <>
      <ul className="flex flex-wrap gap-2">
        {anexos.map((a, n) => (
          <li key={a.id}>
            <button type="button" onClick={() => setAberto(n)} aria-haspopup="dialog" aria-label={`Ampliar print ${n + 1} de ${anexos.length}`} className="block h-[84px] w-[84px] overflow-hidden rounded-xl border-2 border-borda bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/chamados/anexo/${a.id}`} alt={`Print ${n + 1}`} loading="lazy" className="h-full w-full object-cover" />
            </button>
          </li>
        ))}
      </ul>
      <Dialogo aberto={atual !== null} aoFechar={() => setAberto(null)} titulo={atual ? `Print ${(aberto ?? 0) + 1} de ${anexos.length}` : "Print"}>
        {atual && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/chamados/anexo/${atual.id}`} alt={`Print ${(aberto ?? 0) + 1} ampliado`} className="mx-auto max-h-[70dvh] w-auto max-w-full rounded-xl border-2 border-borda bg-white object-contain" />
        )}
      </Dialogo>
    </>
  );
}

export function FormResposta({ ticketId, reabre }: { ticketId: string; reabre: boolean }) {
  const router = useRouter();
  const id = useId();
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [vez, setVez] = useState(0);
  const prints = usePrints();

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;
    if (!texto.trim()) return setErro("Escreva a mensagem antes de enviar.");
    setErro("");
    setEnviando(true);
    const r = await enviarMultipart(`/api/chamados/${ticketId}/mensagens`, { texto }, prints.prints);
    setEnviando(false);
    if (!r.ok) return setErro(r.erro);
    setTexto("");
    // Remonta o campo de prints: limpa as miniaturas.
    setVez((v) => v + 1);
    router.refresh();
  }

  return (
    <form key={vez} onSubmit={enviar} className="cartao flex flex-col gap-3 !p-4 lg:!p-5" noValidate>
      <label htmlFor={`${id}-texto`} className="rotulo">{reabre ? "Responder (isso reabre o chamado)" : "Responder"}</label>
      <textarea id={`${id}-texto`} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={MAX_TEXTO} rows={4} disabled={enviando} className="campo !h-auto py-3" placeholder="Escreva sua resposta" />
      <CampoPrints estado={prints} desabilitado={enviando} />
      {erro && <p role="alert" className="text-sm font-semibold text-alerta">{erro}</p>}
      <button className="btn-cta w-full lg:w-auto lg:self-end lg:px-8" disabled={enviando}>{enviando ? "Enviando..." : "Enviar resposta"}</button>
    </form>
  );
}
