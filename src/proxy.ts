import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

// Optimistic check only: sends visitors without a session cookie to the login page.
// Real authorization happens on the server in getWorkspaceContext() for every page and action.
export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next();
  const url = new URL("/giris", request.url);
  const next = request.nextUrl.pathname + request.nextUrl.search;
  if (next !== "/") url.searchParams.set("next", next);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/((?!api/auth|api/saglik|gizlilik|giris|kayit|sifremi-unuttum|sifre-sifirla|davet|_next|favicon.ico|.*\\.(?:png|jpg|svg|ico|woff2?)$).*)",
  ],
};
