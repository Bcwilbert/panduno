"use client";

import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

// Encerra a sessão e volta ao login. O visual (ícone, texto, linha de menu) vem de quem usa.
export function Sair({ className, rotulo, children, aoSair }: { className?: string; rotulo?: string; children: React.ReactNode; aoSair?: () => void }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className={className}
      aria-label={rotulo}
      onClick={async () => {
        aoSair?.();
        await authClient.signOut();
        router.replace("/login");
        router.refresh();
      }}
    >
      {children}
    </button>
  );
}
