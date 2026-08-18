import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { requireEnv } from "./env";

const COOKIE = "wheel_oauth_state";

function sign(value: string) {
  return createHmac("sha256", requireEnv("AUTH_SECRET")).update(value).digest("base64url");
}

export async function createOAuthState(payload: Record<string, string> = {}) {
  const nonce = crypto.randomUUID();
  const body = JSON.stringify({ nonce, ...payload, ts: Date.now() });
  const encoded = Buffer.from(body).toString("base64url");
  const token = `${encoded}.${sign(encoded)}`;
  const store = await cookies();
  store.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 10,
  });
  return token;
}

export async function consumeOAuthState(
  requestState?: string | null,
): Promise<Record<string, string> | null> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  store.delete(COOKIE);
  if (!token || (requestState && requestState !== token)) return null;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;
  const expected = sign(encoded);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Record<string, string>;
  } catch {
    return null;
  }
}
