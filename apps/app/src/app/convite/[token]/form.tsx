"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { aceitarConvite } from "./actions";

// `modo`: "criar" (primeiro acesso, define a senha) ou "confirmar" (já logado com a conta do convite).
export function FormConvite({ token, email, modo }: { token: string; email: string; modo: "criar" | "confirmar" }) {
  const router = useRouter();
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro("");
    setCarregando(true);
    const f = new FormData(e.currentTarget);
    const senha = String(f.get("senha") ?? "");
    const r = await aceitarConvite(token, {}, f);
    if (!r.ok) {
      setErro(r.erro ?? "Não foi possível aceitar o convite.");
      setCarregando(false);
      return;
    }
    if (modo === "criar") {
      const { error } = await authClient.signIn.email({ email, password: senha });
      if (error) {
        router.replace("/login");
        return;
      }
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      {modo === "criar" && (
        <>
          <label className="block text-sm font-semibold">
            Crie sua senha
            <input name="senha" type="password" autoComplete="new-password" minLength={10} required className="campo mt-1 font-normal" />
            <span className="mt-1 block text-xs font-normal text-suave">No mínimo 10 caracteres.</span>
          </label>
          <label className="block text-sm font-semibold">
            Repita a senha
            <input name="confirmar" type="password" autoComplete="new-password" minLength={10} required className="campo mt-1 font-normal" />
          </label>
        </>
      )}
      {erro && <p role="alert" className="text-sm text-alerta">{erro}</p>}
      <button className="btn-cta w-full" disabled={carregando}>
        {carregando ? "Entrando..." : modo === "criar" ? "Criar senha e entrar" : "Aceitar convite"}
      </button>
    </form>
  );
}
