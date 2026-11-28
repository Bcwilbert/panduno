"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SENHA_MINIMA } from "@/lib/auth-config";
import { CampoSenha } from "@/components/campo-senha";
import { redefinirSenha } from "./actions";

export function FormRedefinir({ token }: { token: string }) {
  const router = useRouter();
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro("");
    setCarregando(true);
    const r = await redefinirSenha({}, new FormData(e.currentTarget));
    if (!r.ok) {
      setErro(r.erro ?? "Não foi possível salvar a senha.");
      setCarregando(false);
      return;
    }
    router.replace("/login?senha=nova");
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-[18px]">
      <input type="hidden" name="token" value={token} />
      <CampoSenha rotulo="Nova senha" autoComplete="new-password" minLength={SENHA_MINIMA} dica={`Use pelo menos ${SENHA_MINIMA} caracteres.`} />
      {erro && <p role="alert" className="text-[15px] font-semibold text-alerta">{erro}</p>}
      <button className="btn-cta btn-cta-lg" disabled={carregando}>{carregando ? "Salvando..." : "Salvar senha nova"}</button>
    </form>
  );
}
