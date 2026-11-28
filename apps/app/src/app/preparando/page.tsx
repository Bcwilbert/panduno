import { redirect } from "next/navigation";
import { lerResolucao } from "@/lib/loja";
import { CartaoAuth } from "@/components/cartao-auth";
import { Sair } from "@/components/sair";
import { Atualizar } from "./atualizar";

export const metadata = { title: "Preparando sua loja" };
export const dynamic = "force-dynamic";

export default async function PreparandoPage() {
  const r = await lerResolucao();
  if (!r) redirect("/login");
  const { resolucao } = r;
  if (resolucao.tipo === "ok") redirect("/");
  if (resolucao.tipo === "seletor") redirect("/lojas");

  if (resolucao.tipo === "preparando") {
    return (
      <CartaoAuth titulo="Estamos preparando sua loja" subtitulo={resolucao.nomeLoja}>
        <p className="mb-4 text-[15px]">Estamos criando o espaço só seu, com banco e acessos separados. Isso leva alguns instantes. Esta página se atualiza sozinha.</p>
        <div className="mb-2 h-3 overflow-hidden rounded-full bg-linha" role="progressbar" aria-label="Preparando a loja">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-salvia" />
        </div>
        <Atualizar />
      </CartaoAuth>
    );
  }
  if (resolucao.tipo === "suspensa") {
    return (
      <CartaoAuth titulo="Acesso restrito" subtitulo={resolucao.nomeLoja}>
        <p className="mb-4 text-[15px]">O uso da loja está pausado porque a assinatura não está ativa. Seus dados continuam guardados. Fale com o suporte para regularizar.</p>
        <Sair />
      </CartaoAuth>
    );
  }
  return (
    <CartaoAuth titulo="Nenhuma loja por aqui" subtitulo="Sua conta ainda não tem vínculo com uma loja.">
      <p className="mb-4 text-[15px]">Peça um convite a quem administra a loja. Ele chega por e-mail.</p>
      <Sair />
    </CartaoAuth>
  );
}
