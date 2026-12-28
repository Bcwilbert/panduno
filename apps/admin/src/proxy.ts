import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// /assinar (checkout), /convite (aceite de convite) e /kit (entrega do Kit Preço Certo) são públicos. Barreira rápida: sem cookie de sessão, vai para /login. A validação real da sessão
// (e do papel) acontece no layout do painel e nas actions.
export function proxy(req: NextRequest) {
  if (!getSessionCookie(req)) return NextResponse.redirect(new URL("/login", req.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next|login|convite(?:/|$)|assinar(?:/|$)|kit(?:/|$)|favicon.ico|.*\\..*).*)"],
};
