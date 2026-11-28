import Link from "next/link";
import { MolduraEntrada } from "@/components/moldura-entrada";
import { FormEsqueci } from "./form";

export const metadata = { title: "Esqueci minha senha" };

export default function EsqueciSenhaPage() {
  return (
    <MolduraEntrada titulo="Esqueci minha senha" subtitulo="Digite o e-mail da sua conta. Enviamos um link para você criar uma senha nova.">
      <FormEsqueci />
      <Link href="/login" className="link-texto self-center">Voltar para entrar</Link>
    </MolduraEntrada>
  );
}
