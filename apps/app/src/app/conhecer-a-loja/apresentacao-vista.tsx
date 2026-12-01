"use client";

import { useEffect } from "react";
import { apresentacaoVista } from "./actions";

// Marca a apresentação como vista depois que a tela do aviso aparece no navegador (não na renderização do servidor).
export function ApresentacaoVista() {
  useEffect(() => {
    void apresentacaoVista().catch(() => {});
  }, []);
  return null;
}
