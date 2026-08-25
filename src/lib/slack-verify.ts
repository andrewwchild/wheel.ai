import { createHmac, timingSafeEqual } from "crypto";
import { optionalEnv } from "@/lib/env";

export function verifySlackSignature(rawBody: string, timestamp: string | null, signature: string | null) {
  const secret = optionalEnv("SLACK_SIGNING_SECRET");
  if (!secret || !timestamp || !signature) return !secret;
  const fiveMinutes = 60 * 5;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > fiveMinutes) {
    return false;
  }
  const base = `v0:${timestamp}:${rawBody}`;
  const digest = `v0=${createHmac("sha256", secret).update(base).digest("hex")}`;
  const a = Buffer.from(digest);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}
