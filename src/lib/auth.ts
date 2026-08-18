import NextAuth from "next-auth";
import { authConfig } from "./auth.config";
import { ensureWorkspaceForUser, upsertUser } from "./workspace";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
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
