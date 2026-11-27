"use client";

import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export function Sair() {
  const router = useRouter();
  return (
    <button
      className="text-xs text-marfim/70 underline-offset-2 hover:text-marfim hover:underline"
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
