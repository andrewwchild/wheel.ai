"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { features, type DocumentKind } from "@/db/schema";
import { auth } from "@/lib/auth";
import { generateFeatureDocument } from "@/lib/content";
import { ensureContentSchema } from "@/db/ensure";

export async function createFeatureDocument(formData: FormData) {
  const session = await auth();
  if (!session?.workspaceId) redirect("/login");

  const featureId = String(formData.get("featureId") ?? "");
  const kind = String(formData.get("kind") ?? "") as DocumentKind;
  if (!featureId || (kind !== "faq" && kind !== "collateral")) {
    redirect("/features");
  }

  await ensureContentSchema();

  const db = getDb();
  const feature = await db.query.features.findFirst({
    where: and(eq(features.id, featureId), eq(features.workspaceId, session.workspaceId)),
  });
  if (!feature) redirect("/features");

  const document = await generateFeatureDocument(feature, kind);
  revalidatePath("/features");
  revalidatePath("/content");
  revalidatePath(`/features/${feature.id}`);
  redirect(`/content/${document.id}`);
}
