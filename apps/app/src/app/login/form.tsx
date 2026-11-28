"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

// Só caminhos internos: evita mandar a pessoa para outro site depois do login.
const destinoSeguro = (p?: string) => (p && p.startsWith("/") && !p.startsWith("//") ? p : "/");

export function FormLogin({ proximo }: { proximo?: string }) {
  const router = useRouter();
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro("");
    setCarregando(true);
    const f = new FormData(e.currentTarget);
    const { error } = await authClient.signIn.email({ email: String(f.get("email")), password: String(f.get("senha")) });
    if (error) {
      setErro("E-mail ou senha incorretos.");
      setCarregando(false);
      return;
    }
    router.replace(destinoSeguro(proximo));
    router.refresh();
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <label className="block text-sm font-semibold">
        E-mail
        <input name="email" type="email" autoComplete="username" required className="campo mt-1 font-normal" />
      </label>
      <label className="block text-sm font-semibold">
        Senha
        <input name="senha" type="password" autoComplete="current-password" required className="campo mt-1 font-normal" />
      </label>
      {erro && <p role="alert" className="text-sm text-alerta">{erro}</p>}
      <button className="btn-cta w-full" disabled={carregando}>{carregando ? "Entrando..." : "Entrar"}</button>
    </form>
  );
}
