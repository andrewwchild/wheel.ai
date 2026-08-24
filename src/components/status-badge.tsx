const statusStyles: Record<string, string> = {
  shipped: "bg-teal-50 text-teal-800 ring-teal-200",
  in_progress: "bg-amber-50 text-amber-800 ring-amber-200",
  upcoming: "bg-stone-100 text-stone-700 ring-stone-200",
};

const statusLabels: Record<string, string> = {
  shipped: "Shipped",
  in_progress: "In flight",
  upcoming: "Upcoming",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${statusStyles[status] ?? statusStyles.upcoming}`}
    >
      {statusLabels[status] ?? status}
    </span>
  );
}

export function AudienceBadge({ audience }: { audience: string }) {
  const internal = audience === "internal";
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
        internal ? "bg-stone-100 text-stone-600 ring-stone-200" : "bg-violet-50 text-violet-800 ring-violet-200"
      }`}
    >
      {internal ? "Internal" : "Sales"}
    </span>
  );
}
