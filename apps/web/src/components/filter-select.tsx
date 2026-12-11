"use client";

/** Small labelled dropdown used in the filter bars. A native select: fast and keyboard-friendly. */
export function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
      {label}
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 max-w-44 border border-border bg-background px-1.5 text-xs text-foreground outline-none hover:border-foreground/40 focus:border-highlight"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function SearchBox({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  return (
    <input
      id={id}
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Search  /"
      aria-label="Search"
      className="h-7 w-48 border border-border bg-background px-2 text-xs outline-none placeholder:text-muted-foreground hover:border-foreground/40 focus:border-highlight"
    />
  );
}

/** Distinct non-empty values of a field, sorted, as dropdown options with counts. */
export function optionsFrom<T>(rows: T[], get: (r: T) => string | null | undefined, allLabel = "All") {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const v = get(r);
    if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return [
    { value: "", label: allLabel },
    ...[...counts.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([v, n]) => ({ value: v, label: `${v} (${n})` })),
  ];
}
