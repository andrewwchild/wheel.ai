import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users, workspaceMembers, workspaces } from "@/db/schema";
import { demoEmail } from "./env";

function slugify(input: string) {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${base || "workspace"}-${crypto.randomUUID().slice(0, 8)}`;
}

export async function upsertUser(input: {
  email: string;
  name?: string | null;
  image?: string | null;
  githubUserId?: string | null;
}) {
  const db = getDb();
  const existing = await db.query.users.findFirst({
    where: eq(users.email, input.email),
  });

  if (existing) {
    const [updated] = await db
      .update(users)
      .set({
        name: input.name ?? existing.name,
        image: input.image ?? existing.image,
        githubUserId: input.githubUserId ?? existing.githubUserId,
        updatedAt: new Date(),
      })
      .where(eq(users.id, existing.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(users)
    .values({
      email: input.email,
      name: input.name,
      image: input.image,
      githubUserId: input.githubUserId,
    })
    .returning();
  return created;
}

export async function attachToNorthloop(user: { id: string }) {
  const db = getDb();
  let workspace = await db.query.workspaces.findFirst({
    where: eq(workspaces.slug, "northloop"),
  });
  if (!workspace) {
    const [created] = await db
      .insert(workspaces)
      .values({ name: "Northloop", slug: "northloop" })
      .returning();
    workspace = created;
  }
  const membership = await db.query.workspaceMembers.findFirst({
    where: and(eq(workspaceMembers.userId, user.id), eq(workspaceMembers.workspaceId, workspace.id)),
  });
  if (!membership) {
    await db.insert(workspaceMembers).values({
      workspaceId: workspace.id,
      userId: user.id,
      role: "owner",
    });
  }
  return workspace.id;
}

export async function ensureWorkspaceForUser(user: {
  id: string;
  email: string;
  name?: string | null;
}) {
  if (user.email === demoEmail()) {
    return attachToNorthloop(user);
  }

  const db = getDb();
  const membership = await db.query.workspaceMembers.findFirst({
    where: eq(workspaceMembers.userId, user.id),
  });
  if (membership) {
    return membership.workspaceId;
  }

  const display = user.name?.trim() || user.email.split("@")[0] || "Workspace";
  const [workspace] = await db
    .insert(workspaces)
    .values({
      name: `${display}'s workspace`,
      slug: slugify(display),
    })
    .returning();

  await db.insert(workspaceMembers).values({
    workspaceId: workspace.id,
    userId: user.id,
    role: "owner",
  });

  return workspace.id;
}

export async function getWorkspaceById(id: string) {
  const db = getDb();
  return db.query.workspaces.findFirst({
    where: eq(workspaces.id, id),
  });
}

export async function getWorkspaceForUser(userId: string) {
  const db = getDb();
  const membership = await db.query.workspaceMembers.findFirst({
    where: eq(workspaceMembers.userId, userId),
  });
  if (!membership) return null;
  return db.query.workspaces.findFirst({
    where: eq(workspaces.id, membership.workspaceId),
  });
}

export async function assertWorkspaceMember(userId: string, workspaceId: string) {
  const db = getDb();
  const membership = await db.query.workspaceMembers.findFirst({
    where: and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.workspaceId, workspaceId)),
  });
  if (!membership) {
    throw new Error("Not a member of this workspace");
  }
  return membership;
}
