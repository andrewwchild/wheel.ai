import { createFeatureDocument } from "@/app/features/actions";
import { PendingButton } from "@/components/pending-button";

const buttonClass =
  "rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-ink hover:bg-stone-50 disabled:opacity-60";

export function ContentActions({
  featureId,
  layout = "row",
}: {
  featureId: string;
  layout?: "row" | "stack";
}) {
  return (
    <div className={layout === "stack" ? "flex flex-col gap-2" : "flex flex-wrap gap-2"}>
      <form action={createFeatureDocument}>
        <input type="hidden" name="featureId" value={featureId} />
        <input type="hidden" name="kind" value="faq" />
        <PendingButton className={buttonClass}>Create FAQ / help article</PendingButton>
      </form>
      <form action={createFeatureDocument}>
        <input type="hidden" name="featureId" value={featureId} />
        <input type="hidden" name="kind" value="collateral" />
        <PendingButton className={buttonClass}>Create sales collateral</PendingButton>
      </form>
    </div>
  );
}
