export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function optionalEnv(name: string): string | undefined {
  const value = process.env[name];
  return value && value.length > 0 ? value : undefined;
}

export function demoPassword() {
  return optionalEnv("DEMO_PASSWORD");
}

export function demoEmail() {
  return optionalEnv("DEMO_EMAIL") ?? "alex.rivera@northloop.io";
}

export function demoName() {
  return optionalEnv("DEMO_NAME") ?? "Alex Rivera";
}

export function isDemoMode() {
  return Boolean(demoPassword());
}

export function isGitHubAuthConfigured() {
  const id = optionalEnv("AUTH_GITHUB_ID");
  const secret = optionalEnv("AUTH_GITHUB_SECRET");
  if (!id || !secret) return false;
  if (id === "placeholder" || secret === "placeholder") return false;
  return true;
}

export function appUrl() {
  return (
    optionalEnv("APP_URL") ||
    optionalEnv("AUTH_URL") ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")
  );
}
