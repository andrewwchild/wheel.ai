const styles: Record<string, string> = {
  shipped: "bg-teal-50 text-teal-800 ring-teal-200",
  in_progress: "bg-amber-50 text-amber-800 ring-amber-200",
  upcoming: "bg-stone-100 text-stone-700 ring-stone-200",
};

const labels: Record<string, string> = {
  shipped: "Shipped",
  in_progress: "In flight",
  upcoming: "Upcoming",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${styles[status] ?? styles.upcoming}`}
    >
      {labels[status] ?? status}
    </span>
  );
}
