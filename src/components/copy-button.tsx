"use client";

import { useState } from "react";

export function CopyButton({
  text,
  label = "Copy markdown",
}: {
  text: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-ink hover:bg-stone-50"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      }}
    >
      {copied ? "Copied" : label}
    </button>
  );
}
