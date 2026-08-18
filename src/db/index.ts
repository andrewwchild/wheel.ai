import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type Db = ReturnType<typeof drizzle<typeof schema>>;

const globalForDb = globalThis as unknown as {
  postgres?: ReturnType<typeof postgres>;
  drizzle?: Db;
};

function requireDatabaseUrl() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  return url;
}

function getClient() {
  if (!globalForDb.postgres) {
    globalForDb.postgres = postgres(requireDatabaseUrl(), {
      max: 1,
      prepare: false,
    });
  }
  return globalForDb.postgres;
}

export function getDb(): Db {
  if (!globalForDb.drizzle) {
    globalForDb.drizzle = drizzle(getClient(), { schema });
  }
  return globalForDb.drizzle;
}
