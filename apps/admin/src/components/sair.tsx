"use client";

import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export function Sair() {
  const router = useRouter();
  return (
    <button
      className="px-3.5 text-left text-[13px] text-marfim/80 underline underline-offset-2 hover:text-marfim"
      onClick={async () => {
        await authClient.signOut();
        router.replace("/login");
        router.refresh();
      }}
    >
      Sair
    </button>
  );
}
