"use client";

import { useState, useTransition } from "react";
import type { Estado } from "@/lib/acao";
import { IconeMais } from "@/components/icones";

// "Crie com um clique": cada botão chama a ação do servidor com o nome e mostra o erro, se houver.
export function ChipsCriar({ nomes, acao }: { nomes: string[]; acao: (nome: string) => Promise<Estado> }) {
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState("");
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {nomes.map((nome) => (
          <button
            key={nome}
            type="button"
            className="chip"
            disabled={pendente}
            onClick={() =>
              iniciar(async () => {
                setErro("");
                const r = await acao(nome);
                if (r.erro) setErro(r.erro);
              })
            }
          >
            <IconeMais tamanho={16} traco={2.8} />
            {nome}
          </button>
        ))}
      </div>
      {erro && <p role="alert" className="text-sm font-semibold text-alerta">{erro}</p>}
    </div>
  );
}
