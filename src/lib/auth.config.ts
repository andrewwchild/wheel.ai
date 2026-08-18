import type { NextAuthConfig } from "next-auth";
import GitHub from "next-auth/providers/github";
import { optionalEnv } from "./env";

export const authConfig = {
  trustHost: true,
  providers: [
    GitHub({
      clientId: optionalEnv("AUTH_GITHUB_ID"),
      clientSecret: optionalEnv("AUTH_GITHUB_SECRET"),
    }),
  ],
  pages: {
    signIn: "/login",
  },
} satisfies NextAuthConfig;
