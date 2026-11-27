"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export function FormLogin() {
  const router = useRouter();
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro("");
    setCarregando(true);
    const f = new FormData(e.currentTarget);
    const { error } = await authClient.signIn.email({
      email: String(f.get("email")),
      password: String(f.get("senha")),
    });
    if (error) {
      setErro("E-mail ou senha incorretos.");
      setCarregando(false);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <label className="block text-sm font-medium">
        E-mail
        <input name="email" type="email" autoComplete="username" required className="campo mt-1" />
      </label>
      <label className="block text-sm font-medium">
        Senha
        <input name="senha" type="password" autoComplete="current-password" required className="campo mt-1" />
      </label>
      {erro && <p role="alert" className="text-sm text-terracota">{erro}</p>}
      <button className="btn w-full" disabled={carregando}>{carregando ? "Entrando..." : "Entrar"}</button>
    </form>
  );
}
