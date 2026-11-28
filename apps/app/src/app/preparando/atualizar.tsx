"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Sem visual: só pergunta de novo ao servidor a cada poucos segundos. Quando a loja ficar pronta, a página redireciona sozinha.
export function Atualizar() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
