import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { ensureContentSchema } from "@/db/ensure";
import { getWorkspaceById } from "@/lib/workspace";
import { Nav } from "@/components/nav";

export async function requireSession() {
  const session = await auth();
  if (!session?.user?.id || !session.workspaceId) {
    redirect("/login");
  }
  return session;
}

export async function AppShell({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  await ensureContentSchema();
  const workspace = await getWorkspaceById(session.workspaceId);
  return (
    <div className="min-h-screen">
      <Nav email={session.user.email} workspaceName={workspace?.name} />
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  );
}
