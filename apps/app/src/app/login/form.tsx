"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { CampoSenha } from "@/components/campo-senha";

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
    <form onSubmit={enviar} className="flex flex-col gap-[18px]">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="login-email" className="rotulo">E-mail</label>
        <input id="login-email" name="email" type="email" autoComplete="email" placeholder="voce@exemplo.com" required className="campo" />
      </div>
      <CampoSenha autoComplete="current-password" />
      {erro && <p role="alert" className="text-[15px] font-semibold text-alerta">{erro}</p>}
      <button className="btn-cta btn-cta-lg mt-1" disabled={carregando}>{carregando ? "Entrando..." : "Entrar"}</button>
    </form>
  );
}
