import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/sessao";
import { podeVer } from "@/lib/permissoes";
import { Cabecalho } from "@/components/cabecalho";
import { AbasConfig } from "@/components/abas-config";

export default async function ConfiguracoesLayout({ children }: { children: React.ReactNode }) {
  const eu = await exigirSessao();
  const abas = [
    ...(podeVer(eu.role, "usuarios") ? [{ href: "/configuracoes/usuarios", rotulo: "Usuários" }] : []),
    ...(podeVer(eu.role, "pagamentos") ? [{ href: "/configuracoes/pagamentos", rotulo: "Pagamentos (Stripe)" }] : []),
  ];
  if (abas.length === 0) redirect("/");
  return (
    <>
      <Cabecalho titulo="Configurações" subtitulo="Quem acessa o painel e como os pagamentos são recebidos" />
      <AbasConfig abas={abas} />
      {children}
    </>
  );
}
