import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/lib/auth.config";

const { auth } = NextAuth(authConfig);

const publicExact = new Set(["/", "/login"]);
const publicPrefixes = [
  "/api/auth",
  "/api/inngest",
  "/api/github/webhook",
  "/api/slack/events",
  "/api/slack/commands",
  "/api/slack/interactive",
  "/api/health",
];

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const isPublic =
    publicExact.has(pathname) || publicPrefixes.some((prefix) => pathname.startsWith(prefix));

  if (!req.auth && !isPublic) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(url);
  }

  if (req.auth && (pathname === "/login" || pathname === "/")) {
    const url = req.nextUrl.clone();
    url.pathname = "/features";
    url.search = "";
    return NextResponse.redirect(url);
  }
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
