import { signIn } from "@/lib/auth";
import { isDemoMode, isGitHubAuthConfigured } from "@/lib/env";

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <Login
      githubReady={isGitHubAuthConfigured()}
      demoReady={isDemoMode()}
      searchParams={searchParams}
    />
  );
}

async function Login({
  githubReady,
  demoReady,
  searchParams,
}: {
  githubReady: boolean;
  demoReady: boolean;
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const failed = error === "CredentialsSignin";

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <p className="font-display text-2xl">Wheel</p>
      <h1 className="mt-6 font-display text-4xl">Sign in</h1>
      <p className="mt-3 text-ink-muted">
        Open the Northloop demo workspace, or sign in with GitHub for your own tenant.
      </p>
      {failed ? (
        <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          Demo password did not match.
        </p>
      ) : null}

      {demoReady ? (
        <form
          className="mt-8 space-y-3"
          action={async (formData) => {
            "use server";
            await signIn("demo", {
              password: String(formData.get("password") ?? ""),
              redirectTo: "/features",
            });
          }}
        >
          <label className="block text-sm text-ink-muted">
            Demo password
            <input
              name="password"
              type="password"
              required
              className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-accent"
            />
          </label>
          <button
            type="submit"
            className="w-full rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-white hover:bg-stone-800"
          >
            Enter Northloop demo
          </button>
        </form>
      ) : null}

      {githubReady ? (
        <form
          className={demoReady ? "mt-4" : "mt-8"}
          action={async () => {
            "use server";
            await signIn("github", { redirectTo: "/features" });
          }}
        >
          <button
            type="submit"
            className="w-full rounded-md border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-ink hover:bg-stone-50"
          >
            Continue with GitHub
          </button>
        </form>
      ) : !demoReady ? (
        <p className="mt-8 rounded-md border border-stone-200 bg-paper-raised p-4 text-sm text-ink-muted">
          Set <code className="text-ink">DEMO_PASSWORD</code> for the hosted demo, or{" "}
          <code className="text-ink">AUTH_GITHUB_ID</code> and{" "}
          <code className="text-ink">AUTH_GITHUB_SECRET</code> for GitHub login.
        </p>
      ) : null}
    </main>
  );
}
