"use client";
/** Small form pieces shared by the settings pages (M1 plain style). */

export const inputCls =
  "w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30";

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

export const toLines = (s: string) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

/** A list edited as one item per line (order = rank where it matters). */
export function LinesField({
  label,
  hint,
  value,
  onChange,
  rows = 4,
  name,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  name: string;
}) {
  return (
    <Field label={label} hint={hint ?? "One per line."}>
      <textarea name={name} data-testid={`field-${name}`} className={inputCls} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-md border border-border p-4">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}
