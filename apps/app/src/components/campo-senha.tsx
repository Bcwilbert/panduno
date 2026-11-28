"use client";

import { useId, useState } from "react";

// Campo de senha com "Mostrar": o rótulo e o botão ficam na mesma linha, como nas telas de entrada.
export function CampoSenha({
  name = "senha",
  rotulo = "Senha",
  autoComplete,
  minLength,
  dica,
  required = true,
}: {
  name?: string;
  rotulo?: string;
  autoComplete: "current-password" | "new-password";
  minLength?: number;
  dica?: string;
  required?: boolean;
}) {
  const id = useId();
  const [visivel, setVisivel] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="rotulo">{rotulo}</label>
        <button type="button" onClick={() => setVisivel((v) => !v)} aria-pressed={visivel} aria-controls={id} className="-my-2 min-h-11 px-1 text-[15px] font-semibold underline underline-offset-4">
          {visivel ? "Ocultar" : "Mostrar"}
        </button>
      </div>
      <input id={id} name={name} type={visivel ? "text" : "password"} autoComplete={autoComplete} minLength={minLength} required={required} aria-describedby={dica ? `${id}-dica` : undefined} className="campo" />
      {dica && <span id={`${id}-dica`} className="text-sm text-suave">{dica}</span>}
    </div>
  );
}
