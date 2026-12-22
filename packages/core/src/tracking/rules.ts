/**
 * What each kind of email does to an application (spec §3.1 step 3).
 * Statuses are keys of the application_statuses table (seeded in 0002).
 */

export const EMAIL_KINDS = ["confirmation", "rejection", "oa", "interview", "offer", "needs_reply", "other"] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

/** The application_event_type each kind is stored as (needs_reply goes to the Inbox instead). */
export const EVENT_TYPE: Record<EmailKind, "confirmation" | "rejection" | "oa" | "interview" | "offer" | "manual" | null> = {
  confirmation: "confirmation",
  rejection: "rejection",
  oa: "oa",
  interview: "interview",
  offer: "offer",
  needs_reply: null,
  other: "manual",
};

/** The status an email of this kind moves an application to, if any. */
export const TARGET_STATUS: Record<EmailKind, string | null> = {
  confirmation: null,
  rejection: "rejected",
  oa: "oa",
  interview: "interview",
  offer: "offer",
  needs_reply: null,
  other: null,
};

/** How far along each status is. Emails only move an application forward. */
const PROGRESS: Record<string, number> = {
  applied: 10,
  incomplete: 10,
  under_review: 20,
  referred: 25,
  oa: 30,
  assessment_done: 35,
  take_home: 40,
  interview_scheduled: 50,
  interview: 55,
  offer: 60,
};

/**
 * Works out the new status, or null to leave it alone.
 * - A rejection closes any application that isn't already closed (an offer stays an offer).
 * - OA / interview / offer only move forward ("interview" doesn't go back to "oa").
 * - A closed application is reopened only if the app closed it itself (auto-rejected
 *   after 30 days) and the company has now written back with progress.
 */
export function nextStatus(current: string, kind: EmailKind, opts: { autoRejected?: boolean } = {}): string | null {
  const target = TARGET_STATUS[kind];
  if (!target || target === current) return null;
  if (target === "rejected") {
    return ["rejected", "offer", "not_pursuing", "expired"].includes(current) ? null : "rejected";
  }
  if (current === "rejected") return opts.autoRejected ? target : null;
  if (["not_pursuing", "expired"].includes(current)) return null;
  const from = PROGRESS[current];
  const to = PROGRESS[target]!;
  if (from === undefined || to > from) return target;
  return null;
}

export const KIND_LABELS: Record<EmailKind, string> = {
  confirmation: "Application received",
  rejection: "Rejection",
  oa: "Online assessment",
  interview: "Interview",
  offer: "Offer",
  needs_reply: "Needs reply",
  other: "Email",
};
