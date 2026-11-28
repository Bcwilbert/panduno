import Link from "next/link";
import { nomesDosSetoresDoConvite, situacaoDoConvite } from "@/lib/convites";
import { getSessao } from "@/lib/sessao";
import { Avatar } from "@/components/avatar";
import { Logo, Simbolo } from "@/components/panda";
import { FormConvite } from "./form";

export const metadata = { title: "Convite", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const PASSOS = ["Você cria a sua senha.", "Entra na loja com o seu e-mail.", "Vê só os setores em que trabalha."];

export default async function ConvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await situacaoDoConvite(token);
  if (!s) {
    return (
      <main className="flex min-h-screen flex-col items-center bg-creme px-6 pb-7 pt-10 lg:justify-center">
        <div className="flex w-full max-w-[440px] flex-1 flex-col gap-[18px] lg:flex-none">
          <Simbolo tamanho={112} className="self-center" />
          <div className="flex flex-col gap-2 text-center">
            <h1 className="text-[34px] leading-[1.1]">Convite indisponível</h1>
            <p className="text-suave">Este link já foi usado, venceu ou foi trocado por um mais novo. Peça a quem convidou você para enviar outro.</p>
          </div>
          <Link href="/login" className="btn-cta btn-cta-lg">Ir para a tela de entrar</Link>
        </div>
      </main>
    );
  }
  const { convite } = s;
  const titular = convite.papel === "TITULAR";
  const [sessao, setores] = await Promise.all([getSessao(), titular ? [] : nomesDosSetoresDoConvite(convite.tenantId, convite.setorIds)]);
  const logadaCerta = !!s.identityId && sessao?.identityId === s.identityId;
  const nomeAvatar = s.quemConvidou ?? s.nomeLoja;

  return (
    <div className="flex min-h-screen flex-col bg-creme lg:flex-row">
      <section className="flex flex-col gap-[18px] px-6 pb-0 pt-5 lg:flex-1 lg:basis-1/2 lg:bg-salvia-claro lg:px-14 lg:pb-12 lg:pt-8">
        <Logo className="self-center lg:self-start" />
        <div className="flex flex-1 flex-col items-center lg:justify-center">
          <div className="flex w-full max-w-[440px] flex-col gap-3.5 rounded-3xl bg-salvia-claro p-5 lg:max-w-[460px] lg:gap-[18px] lg:rounded-[28px] lg:bg-white lg:p-7">
            <div className="flex items-center gap-3.5 lg:gap-4">
              <Avatar nome={nomeAvatar} tamanho={52} cor="bg-salvia" className="lg:!h-16 lg:!w-16 lg:!text-xl" />
              <div className="flex min-w-0 flex-col gap-0.5">
                {titular ? (
                  <>
                    <span className="font-titulo text-[22px] font-semibold leading-[1.15] lg:text-[26px]">Sua loja está pronta</span>
                    <span className="lg:text-[17px]">a <strong>{s.nomeLoja}</strong> espera por você</span>
                  </>
                ) : s.quemConvidou ? (
                  <>
                    <span className="font-titulo text-[22px] font-semibold leading-[1.15] lg:text-[26px]">{s.quemConvidou} convidou você</span>
                    <span className="lg:text-[17px]">para a equipe da <strong>{s.nomeLoja}</strong></span>
                  </>
                ) : (
                  <span className="font-titulo text-[22px] font-semibold leading-[1.15] lg:text-[26px]">Você foi convidado para a equipe da {s.nomeLoja}</span>
                )}
              </div>
            </div>
            {setores.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t-2 border-salvia-borda pt-3 lg:border-linha lg:pt-4">
                <span className="text-[15px] lg:text-base">Você vai trabalhar em:</span>
                {setores.map((nome) => (
                  <span key={nome} className="pill pill-mel lg:!px-3.5 lg:!text-[15px]">{nome}</span>
                ))}
              </div>
            )}
            <div className="hidden flex-col gap-3 border-t-2 border-linha pt-4 lg:flex">
              <span className="font-semibold">Como funciona</span>
              {PASSOS.map((p, i) => (
                <div key={p} className="flex items-center gap-3">
                  <span aria-hidden="true" className="flex h-[30px] w-[30px] flex-none items-center justify-center rounded-full bg-espresso text-[15px] font-bold text-marfim">{i + 1}</span>
                  <span>{p}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <main className="flex flex-1 basis-1/2 flex-col items-center px-6 pb-7 pt-[18px] lg:justify-center lg:p-10">
        <div className="flex w-full max-w-[440px] flex-1 flex-col gap-[18px] lg:max-w-[420px] lg:flex-none">
          <div className="flex flex-col gap-1">
            <h1 className="text-[28px] leading-[1.15] lg:text-[38px] lg:leading-[1.12]">{s.temSenha ? "Aceite o convite" : "Falta só criar sua senha"}</h1>
            <p className="break-words text-suave">Convite enviado para {convite.email}</p>
          </div>
          {!s.temSenha ? (
            <FormConvite token={token} email={convite.email} nome={convite.nome} modo="criar" />
          ) : logadaCerta ? (
            <FormConvite token={token} email={convite.email} nome={convite.nome} modo="confirmar" />
          ) : (
            <>
              <p className="text-[15px]">Você já tem conta com este e-mail. Entre para aceitar o convite.</p>
              <Link href={`/login?proximo=${encodeURIComponent(`/convite/${token}`)}`} className="btn-cta btn-cta-lg">Entrar e aceitar o convite</Link>
            </>
          )}
          {!s.temSenha && (
            <span className="mt-auto text-center text-[15px] lg:mt-0">
              Já tem conta? <Link href={`/login?proximo=${encodeURIComponent(`/convite/${token}`)}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Entrar</Link>
            </span>
          )}
        </div>
      </main>
    </div>
  );
}
