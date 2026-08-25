import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { documents, type CollateralPayload, type FaqPayload } from "@/db/schema";
import { AppShell, requireSession } from "@/components/app-shell";
import { ContentActions } from "@/components/content-actions";
import { CopyButton } from "@/components/copy-button";

// Content generation runs an LLM call inline, past the default function timeout.
export const maxDuration = 60;

function FaqView({ payload }: { payload: FaqPayload }) {
  return (
    <>
      <p className="mt-6 max-w-3xl text-lg">{payload.intro}</p>
      <p className="mt-2 text-sm text-ink-muted">{payload.audience}</p>
      <div className="mt-8 space-y-6">
        {payload.questions.map((item) => (
          <section key={item.question}>
            <h2 className="font-medium">{item.question}</h2>
            <p className="mt-2 max-w-3xl text-sm text-ink-muted">{item.answer}</p>
          </section>
        ))}
      </div>
    </>
  );
}

function CollateralView({ payload }: { payload: CollateralPayload }) {
  return (
    <>
      <p className="mt-6 max-w-3xl text-lg">{payload.oneLiner}</p>
      <section className="mt-10">
        <h2 className="font-display text-2xl">Who it is for</h2>
        <p className="mt-3 max-w-3xl text-sm text-ink-muted">{payload.whoItsFor}</p>
      </section>
      <section className="mt-10">
        <h2 className="font-display text-2xl">What changed</h2>
        <p className="mt-3 max-w-3xl text-sm text-ink-muted">{payload.whatChanged}</p>
      </section>
      <section className="mt-10">
        <h2 className="font-display text-2xl">Demo script</h2>
        <ol className="mt-3 max-w-3xl list-decimal space-y-2 pl-5 text-sm text-ink-muted">
          {payload.demoScript.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>
      <section className="mt-10">
        <h2 className="font-display text-2xl">Objection handles</h2>
        <ul className="mt-4 space-y-4">
          {payload.objections.map((item) => (
            <li key={item.objection} className="border-l-2 border-accent pl-4">
              <p className="font-medium">{item.objection}</p>
              <p className="mt-1 text-sm text-ink-muted">{item.response}</p>
            </li>
          ))}
        </ul>
      </section>
      <section className="mt-10">
        <h2 className="font-display text-2xl">Email you can send</h2>
        <p className="mt-3 max-w-3xl whitespace-pre-wrap text-sm text-ink-muted">{payload.emailBlurb}</p>
      </section>
    </>
  );
}

export default async function ContentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession();
  const { id } = await params;
  const db = getDb();
  const document = await db.query.documents.findFirst({
    where: and(eq(documents.id, id), eq(documents.workspaceId, session.workspaceId)),
    with: { feature: true },
  });
  if (!document) notFound();

  const kindLabel = document.kind === "faq" ? "FAQ / help article" : "Sales collateral";

  return (
    <AppShell>
      <Link href="/content" className="text-sm text-ink-muted no-underline hover:text-ink">
        All content
      </Link>
      <p className="mt-4 text-xs uppercase tracking-wide text-ink-muted">{kindLabel}</p>
      <h1 className="mt-2 font-display text-4xl">{document.title}</h1>
      {document.feature ? (
        <p className="mt-2 text-sm text-ink-muted">
          From{" "}
          <Link href={`/features/${document.feature.id}`} className="text-accent">
            {document.feature.title}
          </Link>
        </p>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <CopyButton text={document.bodyMarkdown} />
        {document.feature ? <ContentActions featureId={document.feature.id} /> : null}
      </div>
      <p className="mt-2 text-xs text-ink-muted">
        Copy markdown into a help center, Notion, or a sales deck. Creating again overwrites this
        draft.
      </p>

      {document.payload.kind === "faq" ? (
        <FaqView payload={document.payload} />
      ) : (
        <CollateralView payload={document.payload} />
      )}
    </AppShell>
  );
}
