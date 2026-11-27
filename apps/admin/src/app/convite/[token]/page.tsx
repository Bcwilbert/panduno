import { buscarConviteValido } from "@/lib/convites";
import { ROTULO_ROLE } from "@/lib/permissoes";
import { FormConvite } from "./form";

export const metadata = { title: "Convite", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ConvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const achado = await buscarConviteValido(token);
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-horizontal.svg" alt="Panduno" className="mx-auto mb-8 h-12" />
        <div className="cartao !rounded-3xl">
          {achado ? (
            <>
              <h1 className="mb-1 text-[26px]">Bem-vindo à Central</h1>
              <p className="mb-1 text-[15px]">
                Olá, <strong>{achado.convite.nome}</strong>! Você foi convidado como <strong>{ROTULO_ROLE[achado.convite.role]}</strong>.
              </p>
              <p className="mb-5 text-sm text-suave">{achado.convite.email}</p>
              <FormConvite token={token} email={achado.convite.email} />
            </>
          ) : (
            <>
              <h1 className="mb-1 text-[26px]">Convite indisponível</h1>
              <p className="text-[15px] text-suave">Este link já foi usado, expirou ou foi substituído por um mais novo. Peça a quem convidou você para enviar um novo convite.</p>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
