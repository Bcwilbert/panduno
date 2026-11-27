import { redirect } from "next/navigation";
import { getSessao } from "@/lib/sessao";
import { FormLogin } from "./form";

export const metadata = { title: "Entrar" };

export default async function LoginPage() {
  if (await getSessao()) redirect("/");
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-horizontal.svg" alt="Panduno" className="mx-auto mb-8 h-12" />
        <div className="cartao !rounded-3xl">
          <h1 className="mb-1 text-[26px]">Central Panduno</h1>
          <p className="mb-5 text-[15px] text-suave">Acesso restrito à equipe.</p>
          <FormLogin />
        </div>
      </div>
    </main>
  );
}
