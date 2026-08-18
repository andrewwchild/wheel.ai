import { createHmac, timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { optionalEnv } from "@/lib/env";

function verifySlackSignature(rawBody: string, timestamp: string | null, signature: string | null) {
  const secret = optionalEnv("SLACK_SIGNING_SECRET");
  if (!secret || !timestamp || !signature) return !secret;
  const base = `v0:${timestamp}:${rawBody}`;
  const digest = `v0=${createHmac("sha256", secret).update(base).digest("hex")}`;
  const a = Buffer.from(digest);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const timestamp = request.headers.get("x-slack-request-timestamp");
  const signature = request.headers.get("x-slack-signature");
  if (!verifySlackSignature(rawBody, timestamp, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const payload = JSON.parse(rawBody) as { type?: string; challenge?: string };
  if (payload.type === "url_verification" && payload.challenge) {
    return NextResponse.json({ challenge: payload.challenge });
  }

  return NextResponse.json({ ok: true });
}
