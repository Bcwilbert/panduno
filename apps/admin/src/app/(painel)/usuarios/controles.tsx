"use client";

import { useActionState, useRef, useTransition } from "react";
import { criar, definirAtivo, type Estado } from "./actions";

export function FormNovoUsuario({ podeCriarAdmin }: { podeCriarAdmin: boolean }) {
  const ref = useRef<HTMLFormElement>(null);
  const [estado, acao, pendente] = useActionState<Estado, FormData>(async (anterior, form) => {
    const r = await criar(anterior, form);
    if (r.ok) ref.current?.reset();
    return r;
  }, {});
  return (
    <form ref={ref} action={acao} className="cartao grid gap-3 sm:grid-cols-2">
      <h2 className="text-lg sm:col-span-2">Novo usuário</h2>
      <label className="text-sm font-medium">Nome<input name="name" required className="campo mt-1" /></label>
      <label className="text-sm font-medium">E-mail<input name="email" type="email" required className="campo mt-1" /></label>
      <label className="text-sm font-medium">Senha inicial<input name="password" type="password" minLength={10} autoComplete="new-password" required className="campo mt-1" /></label>
      <label className="text-sm font-medium">Papel
        <select name="role" defaultValue="SUPPORT" className="campo mt-1">
          <option value="SUPPORT">Suporte</option>
          {podeCriarAdmin && <option value="ADMIN">Administrador</option>}
          {podeCriarAdmin && <option value="OWNER">Proprietário</option>}
        </select>
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className="btn" disabled={pendente}>{pendente ? "Criando..." : "Criar usuário"}</button>
        {estado.erro && <p role="alert" className="text-sm text-terracota">{estado.erro}</p>}
        {estado.ok && <p role="status" className="text-sm text-espresso/80">Usuário criado.</p>}
      </div>
    </form>
  );
}

export function BotaoAtivo({ id, ativo }: { id: string; ativo: boolean }) {
  const [pendente, iniciar] = useTransition();
  return (
    <button
      className="btn-sec py-1 text-xs"
      disabled={pendente}
      onClick={() => iniciar(async () => { try { await definirAtivo(id, !ativo); } catch (e) { alert(e instanceof Error ? e.message : "Erro."); } })}
    >
      {ativo ? "Desativar" : "Reativar"}
    </button>
  );
}
