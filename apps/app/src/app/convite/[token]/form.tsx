"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { SENHA_MINIMA } from "@/lib/auth-config";
import { CampoSenha } from "@/components/campo-senha";
import { aceitarConvite } from "./actions";

// `modo`: "criar" (primeiro acesso: nome e senha) ou "confirmar" (já logado com a conta do convite).
export function FormConvite({ token, email, nome, modo }: { token: string; email: string; nome: string; modo: "criar" | "confirmar" }) {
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
    <form onSubmit={enviar} className="flex flex-col gap-[18px]">
      {modo === "criar" && (
        <>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="convite-nome" className="rotulo">Seu nome</label>
            <input id="convite-nome" name="nome" type="text" autoComplete="name" defaultValue={nome} placeholder="Como a equipe chama você" required minLength={2} maxLength={80} className="campo" />
          </div>
          <CampoSenha rotulo="Crie uma senha" autoComplete="new-password" minLength={SENHA_MINIMA} dica={`Use pelo menos ${SENHA_MINIMA} caracteres.`} />
        </>
      )}
      {erro && <p role="alert" className="text-[15px] font-semibold text-alerta">{erro}</p>}
      <button className="btn-cta btn-cta-lg mt-1" disabled={carregando}>{carregando ? "Entrando..." : "Aceitar convite e entrar"}</button>
    </form>
  );
}
