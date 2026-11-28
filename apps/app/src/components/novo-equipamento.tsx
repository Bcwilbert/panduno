"use client";

import { createContext, Fragment, useCallback, useContext, useState } from "react";
import type { Estado } from "@/lib/acao";
import { Dialogo } from "@/components/dialogo";
import { FormAcao } from "@/components/form-acao";

type Sugestao = { nome?: string; setorId?: string; categoria?: string };
const Ctx = createContext<((s?: Sugestao) => void) | null>(null);

// Um só diálogo de "Novo equipamento" para a página inteira: o botão do topo, o "Adicionar na <setor>" e os atalhos
// só mudam o que já vem preenchido. A permissão de verdade é conferida no servidor ao salvar.
export function ProvedorNovoEquipamento({
  acao,
  categorias,
  setores,
  semSetorPermitido,
  children,
}: {
  acao: (e: Estado, f: FormData) => Promise<Estado>;
  categorias: readonly string[];
  setores: { id: string; nome: string }[];
  semSetorPermitido: boolean;
  children: React.ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const [vez, setVez] = useState(0);
  const [sugestao, setSugestao] = useState<Sugestao>({});
  const abrir = useCallback((s: Sugestao = {}) => {
    setSugestao(s);
    setVez((v) => v + 1);
    setAberto(true);
  }, []);
  const fechar = useCallback(() => setAberto(false), []);
  return (
    <Ctx.Provider value={abrir}>
      {children}
      <Dialogo aberto={aberto} aoFechar={fechar} titulo="Novo equipamento">
        <Fragment key={vez}>
          <FormAcao acao={acao} rotulo="Cadastrar">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="equip-nome" className="rotulo">Nome</label>
              <input id="equip-nome" name="nome" required minLength={2} maxLength={60} defaultValue={sugestao.nome ?? ""} placeholder="Ex.: Geladeira 1" className="campo" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="equip-categoria" className="rotulo">Categoria</label>
              <select id="equip-categoria" name="categoria" required defaultValue={sugestao.categoria ?? categorias[0]} className="campo">
                {categorias.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="equip-setor" className="rotulo">Setor</label>
              <select id="equip-setor" name="setor" required={!semSetorPermitido} defaultValue={sugestao.setorId ?? ""} className="campo">
                {semSetorPermitido ? <option value="">Sem setor</option> : <option value="" disabled>Escolha o setor</option>}
                {setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
              </select>
            </div>
          </FormAcao>
        </Fragment>
      </Dialogo>
    </Ctx.Provider>
  );
}

export function BotaoNovoEquipamento({ sugestao, className, children }: { sugestao?: Sugestao; className: string; children: React.ReactNode }) {
  const abrir = useContext(Ctx);
  return (
    <button type="button" className={className} aria-haspopup="dialog" onClick={() => abrir?.(sugestao)}>
      {children}
    </button>
  );
}
