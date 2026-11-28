import Link from "next/link";
import { situacaoDoConvite } from "@/lib/convites";
import { ROTULO_PAPEL } from "@/lib/permissoes";
import { getSessao } from "@/lib/sessao";
import { CartaoAuth } from "@/components/cartao-auth";
import { FormConvite } from "./form";

export const metadata = { title: "Convite", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ConvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await situacaoDoConvite(token);
  if (!s) {
    return (
      <CartaoAuth titulo="Convite indisponível">
        <p className="text-[15px] text-suave">Este link já foi usado, expirou ou foi trocado por um mais novo. Peça a quem convidou você para enviar outro.</p>
      </CartaoAuth>
    );
  }
  const { convite } = s;
  const sessao = await getSessao();
  const logadaCerta = !!s.identityId && sessao?.identityId === s.identityId;
  return (
    <CartaoAuth titulo={`Bem-vindo à ${s.nomeLoja}`}>
      <p className="mb-1 text-[15px]">
        Olá, <strong>{convite.nome}</strong>! Você foi convidado como <strong>{ROTULO_PAPEL[convite.papel]}</strong>.
      </p>
      <p className="mb-5 text-sm text-suave">{convite.email}</p>
      {!s.temSenha ? (
        <FormConvite token={token} email={convite.email} modo="criar" />
      ) : logadaCerta ? (
        <FormConvite token={token} email={convite.email} modo="confirmar" />
      ) : (
        <>
          <p className="mb-4 text-[15px]">Você já tem conta com este e-mail. Entre para aceitar o convite.</p>
          <Link href={`/login?proximo=${encodeURIComponent(`/convite/${token}`)}`} className="btn-cta w-full">Entrar</Link>
        </>
      )}
    </CartaoAuth>
  );
}
