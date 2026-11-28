"use client";

import { useActionState, useEffect, useRef } from "react";
import type { Estado } from "@/lib/acao";
import { CaixaLink } from "@/components/caixa-link";

// Formulário ligado a uma ação do servidor: mostra erro, confirmação e (se vier) o link gerado.
export function FormAcao({
  acao,
  children,
  rotulo,
  sucesso = "Pronto.",
  limpar = true,
  className = "space-y-4",
  secundario = false,
}: {
  acao: (e: Estado, f: FormData) => Promise<Estado>;
  children: React.ReactNode;
  rotulo: string;
  sucesso?: string;
  limpar?: boolean;
  className?: string;
  secundario?: boolean;
}) {
  const [estado, enviar, pendente] = useActionState(acao, {} as Estado);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (estado.ok && limpar) ref.current?.reset();
  }, [estado, limpar]);
  return (
    <form ref={ref} action={enviar} className={className}>
      {children}
      {estado.erro && <p role="alert" className="text-sm text-alerta">{estado.erro}</p>}
      {estado.ok && !estado.link && <p role="status" className="text-sm text-salvia-escuro">{sucesso}</p>}
      {estado.link && (
        <div role="status" className="space-y-2 rounded-xl bg-salvia-claro p-3">
          <p className="text-sm font-semibold text-salvia-escuro">Link pronto. Envie à pessoa (vale por 7 dias, uso único):</p>
          <CaixaLink link={estado.link} />
        </div>
      )}
      <button className={secundario ? "btn-sec" : "btn"} disabled={pendente}>{pendente ? "Salvando..." : rotulo}</button>
    </form>
  );
}
