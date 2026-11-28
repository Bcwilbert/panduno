import Link from "next/link";
import { MolduraEntrada } from "@/components/moldura-entrada";
import { FormRedefinir } from "./form";

export const metadata = { title: "Criar senha nova", robots: { index: false, follow: false } };

// O Better Auth confere o link e manda para cá com ?token=... (ou ?error=INVALID_TOKEN). A conferência final é ao salvar.
export default async function RedefinirSenhaPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  if (!token || error) {
    return (
      <MolduraEntrada titulo="Link vencido" subtitulo="Esse link para criar a senha não vale mais. Peça um novo, é rápido.">
        <Link href="/esqueci-senha" className="btn-cta btn-cta-lg">Pedir um link novo</Link>
        <Link href="/login" className="link-texto self-center">Voltar para entrar</Link>
      </MolduraEntrada>
    );
  }
  return (
    <MolduraEntrada titulo="Criar senha nova" subtitulo="Escolha a senha que você vai usar para entrar.">
      <FormRedefinir token={token} />
      <Link href="/login" className="link-texto self-center">Voltar para entrar</Link>
    </MolduraEntrada>
  );
}
