import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/sessao";
import { podeVer } from "@/lib/permissoes";

export default async function ConfiguracoesIndex() {
  const eu = await exigirSessao();
  redirect(podeVer(eu.role, "usuarios") ? "/configuracoes/usuarios" : "/configuracoes/pagamentos");
}
