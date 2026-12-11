/** Display labels for database values. */
export const LEAD_STATUS_LABEL = {
  not_applied: "Not applied",
  pending: "On hold",
  applied: "Applied",
  skipped: "Skipped",
  closed: "Closed",
  expired: "Expired",
} as const;

export type LeadStatus = keyof typeof LEAD_STATUS_LABEL;

export const LEAD_SOURCE_LABEL: Record<string, string> = {
  simplify: "Simplify",
  yc: "YC",
  csjobs: "csjobs",
  ats: "ATS",
  web: "Web",
  extension: "Extension",
  manual: "Manual",
  import: "Sheet import",
};

/** Short tone per status, used for the little coloured dot. */
export const STATUS_TONE: Record<string, string> = {
  not_applied: "bg-highlight",
  pending: "bg-sky-400",
  applied: "bg-emerald-400",
  skipped: "bg-neutral-600",
  closed: "bg-neutral-600",
  expired: "bg-neutral-600",
  // applications
  under_review: "bg-sky-400",
  referred: "bg-highlight",
  oa: "bg-violet-400",
  assessment_done: "bg-violet-400",
  take_home: "bg-violet-400",
  interview_scheduled: "bg-highlight",
  interview: "bg-highlight",
  offer: "bg-emerald-400",
  rejected: "bg-red-400/70",
  not_pursuing: "bg-neutral-600",
  incomplete: "bg-neutral-500",
};

export function StatusDot({ status }: { status: string }) {
  return <span aria-hidden className={`inline-block size-1.5 shrink-0 rounded-full ${STATUS_TONE[status] ?? "bg-neutral-500"}`} />;
}
