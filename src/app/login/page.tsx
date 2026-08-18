import { signIn } from "@/lib/auth";
import { optionalEnv } from "@/lib/env";

export default function LoginPage() {
  const githubReady = Boolean(optionalEnv("AUTH_GITHUB_ID") && optionalEnv("AUTH_GITHUB_SECRET"));

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <p className="font-display text-2xl">Wheel</p>
      <h1 className="mt-6 font-display text-4xl">Sign in</h1>
      <p className="mt-3 text-ink-muted">
        Use GitHub to enter your workspace. Repo access is granted separately through the GitHub
        App.
      </p>
      {githubReady ? (
        <form
          className="mt-8"
          action={async () => {
            "use server";
            await signIn("github", { redirectTo: "/features" });
          }}
        >
          <button
            type="submit"
            className="w-full rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-white hover:bg-stone-800"
          >
            Continue with GitHub
          </button>
        </form>
      ) : (
        <p className="mt-8 rounded-md border border-stone-200 bg-paper-raised p-4 text-sm text-ink-muted">
          Set <code className="text-ink">AUTH_GITHUB_ID</code> and{" "}
          <code className="text-ink">AUTH_GITHUB_SECRET</code> to enable GitHub login.
        </p>
      )}
    </main>
  );
}
