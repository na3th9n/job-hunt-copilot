/**
 * Outreach limits, labels and dates for the page. The limits and business-day
 * rule mirror packages/core/src/prompts/outreach.ts (the connector enforces them);
 * kept here because @jhc/core/prompts doesn't re-export that file yet.
 */
export const NOTE_LIMIT = 300;
export const DEFAULT_FOLLOW_UP_BUSINESS_DAYS = 5;

/** outreach_status enum, in pipeline order. */
export const OUTREACH_STATUSES = ["to_find", "drafted", "ready_to_send", "sent", "follow_up_due", "replied", "closed"] as const;
export type OutreachStatus = (typeof OUTREACH_STATUSES)[number];

export const OUTREACH_STATUS_LABEL: Record<OutreachStatus, string> = {
  to_find: "To find",
  drafted: "Drafted",
  ready_to_send: "Ready to send",
  sent: "Sent",
  follow_up_due: "Follow-up due",
  replied: "Replied",
  closed: "Closed",
};

export const CONTACT_TYPE_LABEL: Record<string, string> = {
  founder: "Founder",
  engineer: "Engineer",
  alum_engineer: "Alum engineer",
  hiring_manager: "Hiring manager",
  recruiter: "Recruiter",
  friend: "Friend",
  other: "Other",
};

export const CHANNEL_LABEL: Record<string, string> = { linkedin: "LinkedIn", email: "Email", event: "Event", intro: "Intro" };

/** Adds business days (Mon–Fri) to a YYYY-MM-DD date. */
export function addBusinessDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  let left = Math.max(0, Math.round(days));
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) left--;
  }
  return d.toISOString().slice(0, 10);
}

/** A sent message whose follow-up date has come (or the user marked it due). */
export function isFollowUpDue(o: { status: string; follow_up_due: string | null }, today: string) {
  return o.status === "follow_up_due" || (o.status === "sent" && !!o.follow_up_due && o.follow_up_due <= today);
}
