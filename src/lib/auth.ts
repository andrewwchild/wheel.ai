import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { authConfig } from "./auth.config";
import { demoEmail, demoName, demoPassword } from "./env";
import { ensureWorkspaceForUser, upsertUser } from "./workspace";

const demoProvider = Credentials({
  id: "demo",
  name: "Demo",
  credentials: {
    password: { label: "Password", type: "password" },
  },
  async authorize(credentials) {
    const expected = demoPassword();
    if (!expected || credentials?.password !== expected) {
      return null;
    }
    const dbUser = await upsertUser({
      email: demoEmail(),
      name: demoName(),
    });
    await ensureWorkspaceForUser({
      id: dbUser.id,
      email: dbUser.email,
      name: dbUser.name,
    });
    return { id: dbUser.id, email: dbUser.email, name: dbUser.name };
  },
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [...authConfig.providers, ...(demoPassword() ? [demoProvider] : [])],
  callbacks: {
    async jwt({ token, account, profile, user }) {
      if (account && user?.email) {
        const dbUser = await upsertUser({
          email: user.email,
          name: user.name,
          image: user.image,
          githubUserId: profile && "id" in profile ? String(profile.id) : null,
        });
        token.userId = dbUser.id;
        token.workspaceId = await ensureWorkspaceForUser({
          id: dbUser.id,
          email: dbUser.email,
          name: dbUser.name,
        });
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = (token.userId as string) ?? token.sub ?? "";
      }
      session.workspaceId = (token.workspaceId as string) ?? "";
      return session;
    },
  },
});
