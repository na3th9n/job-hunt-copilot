/**
 * The Application tracking prompt (spec §3.1, Milestone 6, D16). The user's
 * own AI reads their Gmail with its own access, classifies job emails and
 * sends back only message ids and one-line summaries. The app does the
 * matching, status changes and the 30-day rule.
 */
import { HARD_RULES, connectionSection, joinSections, profileSection, type PromptContext, type PromptDef } from "./common";

/** Gmail search queries (spec §3.1 step 1). `{after}` is replaced with the start date (YYYY/MM/DD). */
export const TRACKING_QUERIES = {
  confirmations: `after:{after} -in:sent -category:promotions (subject:(applying OR application OR applied OR received OR "interest in" OR "thank you for applying"))`,
  rejections: `after:{after} -in:sent ("unfortunately" OR "not to move forward" OR "other candidates" OR "not be moving forward" OR "regret to inform" OR "decided to pursue")`,
  progress: `after:{after} -in:sent -category:promotions (interview OR assessment OR CodeSignal OR HackerRank OR "take-home" OR "take home" OR "next steps" OR offer OR recruiter)`,
};

/** Steps 5–6: what to ignore and how to classify. Exported so the eval set tests the exact wording. */
export const CLASSIFY_RULES = `5. **Ignore** anything that isn't about one of the user's own job applications: LinkedIn / Indeed / Handshake job alerts and "jobs you may like", LeetCode and other practice sites, newsletters, promotions, webinars, career-fair marketing, and bank, credit card, loan, apartment, school or government "application" emails.
6. **Read before you classify.** The subject line is not enough: many rejections are titled "Thank you for applying" or "Your application to …", and many confirmations say "unfortunately we receive many applications". Open and read every email whose meaning isn't plain from its first lines. Classify by what the email actually says to the user:
   - \`confirmation\`: the application was received (usually automatic).
   - \`rejection\`: they are not moving forward, the role is filled or closed for the user.
   - \`oa\`: an online assessment or coding test (CodeSignal, HackerRank, take-home, etc.).
   - \`interview\`: an invitation to interview or schedule a call, or interview logistics.
   - \`offer\`: a job offer.
   - \`needs_reply\`: a real person (recruiter, referrer, hiring manager, alum) wrote and is waiting for the user's answer, with nothing else above fitting.
   - \`other\`: about one of the user's applications, but none of the above (e.g. "we're still reviewing").`;

function buildTracking(ctx: PromptContext): string {
  return joinSections(
    `# Job Hunt Copilot: track my applications from email (${ctx.today})

You are the user's job-hunt assistant. Read the user's recent email about job applications, work out what each email means, and record it in Job Hunt Copilot so their applications stay up to date. You only **read** email. You never send, reply, draft replies (unless the user asks), archive, label or delete anything, and you never apply to anything.`,
    HARD_RULES,
    connectionSection(ctx.appUrl),
    profileSection(ctx.profile),
    `## Steps

1. Call \`start_run\` with kind \`tracking\`. Keep the runId for the calls below.
2. Call \`get_applications\`. It returns the user's applications (id, company, position, status, dates), their company aliases (e.g. twitch → Amazon) and \`lastTrackingRunAt\`.
3. **Pick the start date:** the day before \`lastTrackingRunAt\`, or 3 days ago if there was no run (or it was more than 14 days ago, then use 14 days ago).
4. **Search Gmail** (excluding sent mail) with each of these searches, replacing {after} with the start date as YYYY/MM/DD. Call \`log_progress\` after each one.
   - Confirmations: \`${TRACKING_QUERIES.confirmations}\`
   - Rejections: \`${TRACKING_QUERIES.rejections}\`
   - Progress (assessments, interviews, offers, recruiters): \`${TRACKING_QUERIES.progress}\`
   - If a search finds nothing, that's fine. Combine the results and drop repeats (same message id).
${CLASSIFY_RULES}
7. **Match** each email to an application from step 2: same company (use the aliases; e.g. an Amazon role may email from Twitch or AWS) and the same role, allowing for different wording ("Software Engineer, New Grad" = "SWE New Grad 2026"). If you're sure, include its \`applicationId\`. If you're not sure, leave it out and give the company and position as the email shows them; the app matches them itself.
   - If you notice a company that always writes under another name, call \`save_company_alias\` (alias → company) once.
8. **Record** with \`record_email_events\` (runId, events: up to 100 per call). For each email give only:
   - \`gmailMessageId\` (the Gmail message id), \`receivedAt\` (ISO date-time), \`kind\`, \`company\`, \`position\` (if the email says it), \`applicationId\` (if matched),
   - \`fromLabel\`: who wrote it, as a short label such as "Recruiter at Acme" or "Acme careers" (no email addresses),
   - \`summary\`: **one line, at most 300 characters, in your own words** (e.g. "Rejected after the phone screen; they'll keep the resume on file."). Never paste the email, quotes from it, headers or signatures: the app refuses anything that looks like an email body.
   - \`needsReply: true\` when a real person is waiting on the user's answer, even if the kind is \`interview\` or \`oa\` (e.g. "please send your availability").
9. Read the results. Each email comes back as \`matched\`, \`created\` (a new application added from a confirmation), \`unmatched\` (with the reason) or \`duplicate\` (already recorded; that's fine). If an email is \`unmatched\` only because the position was missing or several applications fit, look again and re-send it with the position or the \`applicationId\`. Don't re-send anything else.
10. Call \`finish_run\` with a short summary: how many emails you recorded, new applications, status changes, and the emails that need the user's reply (company + one line each). Don't include email text.

## Notes

- The app applies the 30-day rule itself (no reply in 30+ days → assumed rejected). Don't mark anything rejected without an email that says so.
- Don't reply to, draft replies to, or forward any email unless the user asks you to in this conversation. Even then, leave it as a draft for the user to send.
- If you can't read the user's email (no Gmail access), stop, call \`finish_run\` with status \`failed\` and the reason, and tell the user to connect Gmail in their AI.`,
  );
}

export const trackingPrompts: PromptDef[] = [
  {
    id: "tracking",
    title: "Application tracking",
    summary: "Reads your recent job emails with your AI's own Gmail access and updates your applications. Sends the app message ids and one-line summaries only.",
    build: buildTracking,
  },
];
