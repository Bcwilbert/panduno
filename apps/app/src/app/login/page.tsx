import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessao } from "@/lib/sessao";
import { urlPlanos } from "@/lib/central";
import { IconeEnvelope } from "@/components/icones";
import { MolduraEntrada } from "@/components/moldura-entrada";
import { FormLogin } from "./form";

export const metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ proximo?: string; senha?: string }> }) {
  const { proximo, senha } = await searchParams;
  if (await getSessao()) redirect("/");
  return (
    <MolduraEntrada
      titulo="Entrar"
      subtitulo="Que bom ver você de novo."
      rodape={
        <>
          <div className="mt-auto flex items-start gap-3 rounded-[18px] bg-linha p-4 lg:mt-0">
            <IconeEnvelope className="mt-px" />
            <span className="text-[15px]">
              <strong>Recebeu um convite da sua loja?</strong> Abra o link que chegou para você: é por ele que se cria a senha.
            </span>
          </div>
          <span className="text-center text-[15px]">
            Ainda não assina o Panduno?{" "}
            <a href={urlPlanos()} className="font-semibold underline underline-offset-4">Ver os planos</a>
          </span>
        </>
      }
    >
      {senha === "nova" && <p role="status" className="rounded-xl bg-salvia-claro p-3 text-[15px] font-semibold text-salvia-escuro">Senha nova salva. Entre com ela.</p>}
      <FormLogin proximo={proximo} />
      <Link href="/esqueci-senha" className="link-texto self-center">Esqueci minha senha</Link>
    </MolduraEntrada>
  );
}
