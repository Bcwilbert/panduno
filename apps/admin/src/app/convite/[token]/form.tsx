"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { aceitarConvite } from "./actions";

export function FormConvite({ token, email }: { token: string; email: string }) {
  const router = useRouter();
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro("");
    setCarregando(true);
    const f = new FormData(e.currentTarget);
    const senha = String(f.get("senha"));
    const r = await aceitarConvite(token, {}, f);
    if (!r.ok) {
      setErro(r.erro ?? "Não foi possível salvar a senha.");
      setCarregando(false);
      return;
    }
    const { error } = await authClient.signIn.email({ email, password: senha });
    if (error) {
      router.replace("/login");
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <label className="block text-sm font-semibold">
        Crie sua senha
        <input name="senha" type="password" autoComplete="new-password" minLength={10} required className="campo mt-1 font-normal" />
        <span className="mt-1 block text-xs font-normal text-suave">No mínimo 10 caracteres.</span>
      </label>
      <label className="block text-sm font-semibold">
        Repita a senha
        <input name="confirmar" type="password" autoComplete="new-password" minLength={10} required className="campo mt-1 font-normal" />
      </label>
      {erro && <p role="alert" className="text-sm text-alerta">{erro}</p>}
      <button className="btn-cta w-full" disabled={carregando}>{carregando ? "Entrando..." : "Criar senha e entrar"}</button>
    </form>
  );
}
