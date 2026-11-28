import { redirect } from "next/navigation";
import { getSessao } from "@/lib/sessao";
import { CartaoAuth } from "@/components/cartao-auth";
import { FormLogin } from "./form";

export const metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ proximo?: string }> }) {
  const { proximo } = await searchParams;
  if (await getSessao()) redirect("/");
  return (
    <CartaoAuth titulo="Entrar no Panduno" subtitulo="Use o e-mail e a senha que você criou no convite.">
      <FormLogin proximo={proximo} />
    </CartaoAuth>
  );
}
