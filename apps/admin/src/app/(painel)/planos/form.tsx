"use client";

import { useActionState } from "react";
import Link from "next/link";
import { salvarPlano, type EstadoPlano } from "./actions";

export type PlanoForm = {
  id: string | null;
  nome: string;
  slug: string;
  descricao: string;
  preco: string;
  intervalo: "MONTH" | "YEAR";
  trialDias: number;
  fidelidadeMeses: number;
  recursos: string;
  ativo: boolean;
  destaque: boolean;
};

export function FormPlano({ plano }: { plano: PlanoForm }) {
  const [estado, acao, pendente] = useActionState<EstadoPlano, FormData>((anterior, form) => salvarPlano(plano.id, anterior, form), {});
  return (
    <form action={acao} className="cartao grid max-w-2xl gap-4 !rounded-3xl sm:grid-cols-2">
      <label className="text-sm font-semibold">Nome
        <input name="nome" required defaultValue={plano.nome} className="campo mt-1" />
      </label>
      <label className="text-sm font-semibold">Slug (endereço)
        <input name="slug" defaultValue={plano.slug} placeholder="gerado a partir do nome" className="campo mt-1 font-mono" />
      </label>
      <label className="text-sm font-semibold sm:col-span-2">Descrição
        <input name="descricao" defaultValue={plano.descricao} maxLength={300} className="campo mt-1" />
      </label>
      <label className="text-sm font-semibold">Preço (R$)
        <input name="preco" required inputMode="decimal" defaultValue={plano.preco} placeholder="97,00" className="campo mt-1" />
      </label>
      <label className="text-sm font-semibold">Cobrança
        <select name="intervalo" defaultValue={plano.intervalo} className="campo mt-1">
          <option value="MONTH">Mensal</option>
          <option value="YEAR">Anual</option>
        </select>
      </label>
      <label className="text-sm font-semibold">Dias de teste grátis
        <input name="trialDias" type="number" min={0} max={365} defaultValue={plano.trialDias} className="campo mt-1" />
      </label>
      <label className="text-sm font-semibold">Fidelidade (meses)
        <input name="fidelidadeMeses" type="number" min={0} max={36} defaultValue={plano.fidelidadeMeses} className="campo mt-1" />
        <span className="mt-1 block text-xs font-normal text-suave">0 = cancela quando quiser. Conta depois do teste grátis; nesse prazo o cliente não cancela sozinho pelo portal.</span>
      </label>
      <div className="flex flex-col justify-end gap-2 text-sm">
        <label className="flex items-center gap-2"><input name="ativo" type="checkbox" defaultChecked={plano.ativo} /> Ativo (aparece em /assinar)</label>
        <label className="flex items-center gap-2"><input name="destaque" type="checkbox" defaultChecked={plano.destaque} /> Em destaque</label>
      </div>
      <label className="text-sm font-semibold sm:col-span-2">Recursos (um por linha)
        <textarea name="recursos" rows={6} defaultValue={plano.recursos} className="campo mt-1" />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button className="btn-cta" disabled={pendente}>{pendente ? "Salvando..." : "Salvar e sincronizar com a Stripe"}</button>
        <Link href="/planos" className="btn-sec">Voltar</Link>
        {estado.erro && <p role="alert" className="text-sm text-alerta">{estado.erro}</p>}
        {estado.ok && !estado.aviso && <p role="status" className="text-sm text-salvia-escuro">Plano salvo e sincronizado.</p>}
        {estado.aviso && <p role="alert" className="text-sm text-alerta">{estado.aviso}</p>}
      </div>
      {plano.id && <p className="text-xs text-suave sm:col-span-2">Mudar preço ou cobrança cria um preço novo na Stripe e arquiva o antigo; quem já assina continua no valor antigo.</p>}
    </form>
  );
}
