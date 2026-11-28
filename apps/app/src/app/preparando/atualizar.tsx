"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function Atualizar() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [router]);
  return <p className="text-xs text-suave">Verificando a cada poucos segundos.</p>;
}
