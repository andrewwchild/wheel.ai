import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name"),
  image: text("image"),
  githubUserId: text("github_user_id").unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const workspaces = pgTable("workspaces", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("workspace_members_workspace_user_idx").on(table.workspaceId, table.userId),
  ],
);

export const connections = pgTable(
  "connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    encryptedAccessToken: text("encrypted_access_token"),
    encryptedRefreshToken: text("encrypted_refresh_token"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("connections_workspace_provider_idx").on(table.workspaceId, table.provider),
    index("connections_provider_idx").on(table.provider),
  ],
);

export const features = pgTable(
  "features",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    externalId: text("external_id").notNull(),
    title: text("title").notNull(),
    summary: text("summary"),
    status: text("status").notNull(),
    sourceUrl: text("source_url"),
    shippedAt: timestamp("shipped_at", { withTimezone: true }),
    talkingPoints: text("talking_points"),
    audience: text("audience").notNull().default("sales"),
    raw: jsonb("raw").$type<Record<string, unknown>>(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    slackNotifiedAt: timestamp("slack_notified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("features_workspace_source_external_idx").on(
      table.workspaceId,
      table.source,
      table.externalId,
    ),
    index("features_workspace_status_idx").on(table.workspaceId, table.status),
    index("features_workspace_audience_idx").on(table.workspaceId, table.audience),
  ],
);

export const briefings = pgTable(
  "briefings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    bodyMarkdown: text("body_markdown").notNull(),
    payload: jsonb("payload").$type<BriefingPayload>().notNull(),
    periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
    periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
    slackChannelId: text("slack_channel_id"),
    slackMessageTs: text("slack_message_ts"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("briefings_workspace_created_idx").on(table.workspaceId, table.createdAt)],
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    featureId: uuid("feature_id")
      .notNull()
      .references(() => features.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    bodyMarkdown: text("body_markdown").notNull(),
    payload: jsonb("payload").$type<ContentPayload>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("documents_workspace_feature_kind_idx").on(
      table.workspaceId,
      table.featureId,
      table.kind,
    ),
    index("documents_workspace_created_idx").on(table.workspaceId, table.createdAt),
  ],
);

export type BriefingItem = {
  title: string;
  talkingPoint: string;
  whyItMatters?: string;
  url?: string | null;
  source?: string;
  status?: string;
};

export type BriefingPayload = {
  intro: string;
  shipped: BriefingItem[];
  inProgress: BriefingItem[];
  upcoming: BriefingItem[];
};

export type FaqQuestion = {
  question: string;
  answer: string;
};

export type FaqPayload = {
  kind: "faq";
  title: string;
  intro: string;
  audience: string;
  questions: FaqQuestion[];
};

export type CollateralObjection = {
  objection: string;
  response: string;
};

export type CollateralPayload = {
  kind: "collateral";
  title: string;
  oneLiner: string;
  whoItsFor: string;
  whatChanged: string;
  demoScript: string[];
  objections: CollateralObjection[];
  emailBlurb: string;
};

export type ContentPayload = FaqPayload | CollateralPayload;
export type DocumentKind = "faq" | "collateral";

export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(workspaceMembers),
}));

export const workspacesRelations = relations(workspaces, ({ many }) => ({
  members: many(workspaceMembers),
  connections: many(connections),
  features: many(features),
  briefings: many(briefings),
  documents: many(documents),
}));

export const workspaceMembersRelations = relations(workspaceMembers, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [workspaceMembers.workspaceId],
    references: [workspaces.id],
  }),
  user: one(users, {
    fields: [workspaceMembers.userId],
    references: [users.id],
  }),
}));

export const connectionsRelations = relations(connections, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [connections.workspaceId],
    references: [workspaces.id],
  }),
}));

export const featuresRelations = relations(features, ({ one, many }) => ({
  workspace: one(workspaces, {
    fields: [features.workspaceId],
    references: [workspaces.id],
  }),
  documents: many(documents),
}));

export const briefingsRelations = relations(briefings, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [briefings.workspaceId],
    references: [workspaces.id],
  }),
}));

export const documentsRelations = relations(documents, ({ one }) => ({
  workspace: one(workspaces, {
    fields: [documents.workspaceId],
    references: [workspaces.id],
  }),
  feature: one(features, {
    fields: [documents.featureId],
    references: [features.id],
  }),
}));

export type User = typeof users.$inferSelect;
export type Workspace = typeof workspaces.$inferSelect;
export type Connection = typeof connections.$inferSelect;
export type Feature = typeof features.$inferSelect;
export type Briefing = typeof briefings.$inferSelect;
export type FeatureStatus = "shipped" | "in_progress" | "upcoming";
export type Document = typeof documents.$inferSelect;
export type FeatureAudience = "sales" | "internal";
export type SourceProvider = "github" | "jira" | "coda" | "slack";
