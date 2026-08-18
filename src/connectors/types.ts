import type { FeatureStatus, SourceProvider } from "@/db/schema";

export type NormalizedFeature = {
  source: Exclude<SourceProvider, "slack">;
  externalId: string;
  title: string;
  summary?: string | null;
  status: FeatureStatus;
  sourceUrl?: string | null;
  shippedAt?: Date | null;
  talkingPoints?: string | null;
  raw?: Record<string, unknown>;
};

export interface SourceConnector {
  provider: "github" | "jira" | "coda";
  ingest(workspaceId: string, since: Date): Promise<NormalizedFeature[]>;
}
