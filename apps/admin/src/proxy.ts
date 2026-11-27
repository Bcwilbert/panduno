import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// /assinar é público (checkout). Barreira rápida: sem cookie de sessão, vai para /login. A validação real da sessão
// (e do papel) acontece no layout do painel e nas actions.
export function proxy(req: NextRequest) {
  if (!getSessionCookie(req)) return NextResponse.redirect(new URL("/login", req.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next|login|assinar(?:/|$)|favicon.ico|.*\\..*).*)"],
};
