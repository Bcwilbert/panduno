"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { removerChave, salvarChaves, testarConexao, type Estado, type ResultadoTeste } from "./actions";

export type CampoInfo = {
  campo: "publicavel" | "secreta" | "webhook";
  rotulo: string;
  placeholder: string;
  ajuda: string;
  fim: string | null;
  origem: "banco" | "ambiente" | null;
};

export function FormChaves({ campos, podeSalvar }: { campos: CampoInfo[]; podeSalvar: boolean }) {
  const ref = useRef<HTMLFormElement>(null);
  const [pendenteRemocao, iniciar] = useTransition();
  const [estado, acao, pendente] = useActionState<Estado, FormData>(async (anterior, form) => {
    const r = await salvarChaves(anterior, form);
    if (r.ok) ref.current?.reset();
    return r;
  }, {});
  return (
    <form ref={ref} action={acao} className="cartao space-y-4 !rounded-3xl">
      {campos.map((c) => (
        <div key={c.campo}>
          <label className="block text-sm font-semibold" htmlFor={c.campo}>{c.rotulo}</label>
          <p className="mb-1 text-sm text-suave">
            {c.fim ? (
              <>Salva: <span className="font-mono">••••{c.fim}</span> ({c.origem === "banco" ? "no painel" : "variável de ambiente"})</>
            ) : (
              "Não configurada."
            )}
            {" "}{c.ajuda}
          </p>
          <div className="flex gap-2">
            <input
              id={c.campo}
              name={c.campo}
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={c.fim ? "Deixe em branco para manter" : c.placeholder}
              disabled={!podeSalvar}
              className="campo font-mono"
            />
            {c.origem === "banco" && (
              <button
                type="button"
                className="btn-sec shrink-0"
                disabled={pendenteRemocao}
                onClick={() => {
                  if (confirm(`Remover ${c.rotulo.toLowerCase()} salva no painel?`)) iniciar(() => removerChave(c.campo));
                }}
              >
                Remover
              </button>
            )}
          </div>
        </div>
      ))}
      <div className="flex items-center gap-3">
        <button className="btn-cta" disabled={pendente || !podeSalvar}>{pendente ? "Salvando..." : "Salvar chaves"}</button>
        {estado.erro && <p role="alert" className="text-sm text-alerta">{estado.erro}</p>}
        {estado.ok && <p role="status" className="text-sm text-salvia-escuro">Chaves salvas.</p>}
      </div>
    </form>
  );
}

export function BotaoTestar() {
  const [pendente, iniciar] = useTransition();
  const [r, setR] = useState<ResultadoTeste | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button className="btn-sec" disabled={pendente} onClick={() => iniciar(async () => setR(await testarConexao()))}>
        {pendente ? "Testando..." : "Testar conexão"}
      </button>
      {r && (
        <p role="status" className={`text-sm ${r.ok ? "text-salvia-escuro" : "text-alerta"}`}>
          {r.ok ? "OK: " : "Erro: "}{r.mensagem}
        </p>
      )}
    </div>
  );
}
