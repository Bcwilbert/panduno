import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { PREFIXO_COOKIE } from "@/lib/auth-config";

// Barreira rápida: sem cookie de sessão do produto, vai para /login. /login, /esqueci-senha, /redefinir-senha e /convite são públicos.
// A validação real (sessão, vínculo, permissão) acontece nas páginas e nas ações do servidor.
export function proxy(req: NextRequest) {
  if (!getSessionCookie(req, { cookiePrefix: PREFIXO_COOKIE })) {
    const destino = new URL("/login", req.url);
    if (req.nextUrl.pathname !== "/") destino.searchParams.set("proximo", req.nextUrl.pathname);
    return NextResponse.redirect(destino);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next|login|esqueci-senha|redefinir-senha|convite(?:/|$)|favicon.ico|.*\\..*).*)"],
};
