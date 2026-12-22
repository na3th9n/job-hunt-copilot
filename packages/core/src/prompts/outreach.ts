/**
 * The Outreach prompt (M8, spec §3.2 step 5 + §3.4, D20). The user's own AI
 * finds contacts on public pages (each saved with its source link, never a
 * guessed name) and drafts messages. The app and the AI never send anything:
 * the user copies each draft and sends it themselves.
 */
import { HARD_RULES, connectionSection, joinSections, profileSection, type PromptContext, type PromptDef, type PromptProfile } from "./common";

/** Draft limits. The connector rejects anything longer (LinkedIn's note limit is 300). */
export const OUTREACH_LIMITS = {
  connectionNote: 300,
  followUpMessage: 1000,
  emailSubject: 150,
  emailBody: 3000,
  contactNotes: 500,
} as const;

/** Business days from "sent" to "follow up", unless the user's outreach settings say otherwise. */
export const DEFAULT_FOLLOW_UP_BUSINESS_DAYS = 5;

/** Who to contact, by company size (spec §3.2 step 5). The user's own outreach style is added on top. */
export const OUTREACH_STRATEGY = `- **Under ~50 people:** the founder or CTO directly. Lead with a specific take on their product and one thing you shipped. Skip recruiters.
- **~50 to 2,000 people:** an engineer on the team (a school alum if you can find one) for a referral, then the recruiter who owns the role.
- **2,000+ people, and banks:** an alum engineer for a referral, then the university / early-talent recruiter. Apply fast.
- **Staffing or consulting firms:** the recruiter on the posting; ask who the client is.`;

/** The outreach settings stored in profiles.outreach_strategy (jsonb). All optional. */
export type OutreachSettings = {
  style?: string;
  /** true / false forces the TN reminder on or off; unset = on when work authorization mentions TN. */
  tnReminder?: boolean;
  followUpBusinessDays?: number;
};

/**
 * Whether drafts for US roles should mention TN eligibility. Configurable (not
 * hard-coded to anyone): an explicit setting wins; otherwise it's on only when
 * the user's work authorization mentions TN.
 */
export function wantsTnReminder(workAuthorization: string | null | undefined, settings?: OutreachSettings | null): boolean {
  if (typeof settings?.tnReminder === "boolean") return settings.tnReminder;
  return /\bTN\b/.test(workAuthorization ?? "");
}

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

export type OutreachPromptOptions = {
  /** Overrides wantsTnReminder(profile.workAuthorization). */
  tnReminder?: boolean;
};

function strategySection(p: PromptProfile | null, tn: boolean) {
  const proof = p?.proofPoints?.length
    ? p.proofPoints.map((pp) => `  - **${pp.name}:** ${pp.oneLiner}${pp.whenToUse ? ` (use for: ${pp.whenToUse})` : ""}`).join("\n")
    : "  - None saved yet. Call `get_outreach_context`; if there are still none, keep drafts general and tell the user to add proof points in Settings → Profile.";
  return `## Who to contact and what to say

Pick contacts by company size:

${OUTREACH_STRATEGY}
${p?.outreachStyle ? `\nThe user's own outreach style (follow it where it differs): ${p.outreachStyle}\n` : ""}
Pick the **one** proof point that fits each company best:

${proof}
${tn ? "\n**US roles:** the user is TN-eligible. Mention it briefly in the after-accept message and the cold email (\"I'm TN-eligible, so no visa sponsorship is needed\"), not in the 300-character note unless it fits naturally.\n" : ""}`;
}

const FINDING_CONTACTS = `## Finding contacts (public sources only)

- Look only at **public pages**: YC company pages (\`ycombinator.com/companies/<slug>\`), the company's own team / about pages, blog author pages, and web search results that link to public LinkedIn profiles. LinkedIn or other logged-in sites only as the user's own browser shows them; never log in, never automate them.
- **Never guess a name, title or email.** If no public page shows a person, save no person: finish the item with a note like "No public contacts found; try the recruiter on the posting".
- Save each person with \`save_contacts\`: company, name, title, contactType (founder, engineer, alum_engineer, hiring_manager, recruiter, other), linkedinUrl if public, email only if the page shows it, and **sourceUrl: the exact public page where you found the name** (required). Notes: facts from sources only, at most ${OUTREACH_LIMITS.contactNotes} characters.
- Start with \`get_outreach_context\`: it lists contacts the user already has at that company, so you don't add them twice. 1–3 contacts per company is plenty.
- The user confirms each contact you found before sending anything.`;

const DRAFTING = `## Drafts (the user sends them, never you)

For each contact, call \`save_outreach_drafts\` with contactId (from save_contacts) and, when there is one, leadId:

- **channel "linkedin":** \`connectionNote\`: at most **${OUTREACH_LIMITS.connectionNote} characters** (count them; the app rejects longer notes and tells you the length), and \`followUpMessage\`: the "after they accept" message, at most ${OUTREACH_LIMITS.followUpMessage} characters.
- **channel "email"** (only when a public email exists): \`emailSubject\` (≤ ${OUTREACH_LIMITS.emailSubject}) and \`emailBody\` (≤ ${OUTREACH_LIMITS.emailBody}), mentioning the resume is attached.
- Be specific: one real detail about their product or work (from a source), the proof point, one clear ask (a short chat or a referral). No flattery, no filler, no made-up facts.
- **Never send anything.** Don't click Connect, Send or Message. **Never save a Gmail draft unless the user asks you to.** The app only stores the text; the user copies it and sends it themselves.`;

const NETWORKING = `## Networking mode (research_company items)

A \`research_company\` item has a company and no open role. Same steps with no leadId: call \`get_outreach_context\` with the company name, find 1–3 people worth knowing there (an engineer on a team that fits the user's tracks, an alum, a founder at a small startup), save them with their source links, and draft a short LinkedIn note that asks to stay in touch, not for a job.`;

function itemsSection(kinds: Array<"outreach" | "research_company">) {
  return `## Steps

1. \`start_run\` with kind "outreach".
2. \`get_queue\` with kinds ${JSON.stringify(kinds)}. Each item is handed out once. If there are none, finish the run with "Nothing queued" and stop.
3. For each item:
   a. \`get_outreach_context\` (leadId for outreach items, company for research_company items).
   b. Find contacts (below) and save them with \`save_contacts\`.
   c. Write drafts and save them with \`save_outreach_drafts\`.
   d. \`log_progress\` with a step like "Acme: 2 contacts, 2 drafts", then \`finish_queue_item\` (done, or failed with a short reason the user will see).
4. \`finish_run\` with a short summary: which companies, how many contacts and drafts, anything the user should check.`;
}

function leadSection(lead: OutreachLead) {
  const lines = [
    `- Lead id: \`${lead.id}\` (pass it as leadId)`,
    `- Company: ${lead.company}`,
    `- Role: ${lead.role}`,
    lead.location && `- Location: ${lead.location}`,
    lead.url && `- Posting: ${lead.url}`,
    lead.why && `- Why it fits: ${lead.why}`,
    lead.notes && `- Notes: ${lead.notes.slice(0, 800)}`,
  ].filter(Boolean);
  return `## The lead\n\n${lines.join("\n")}`;
}

export type OutreachLead = {
  id: string;
  company: string;
  role: string;
  location?: string | null;
  url?: string | null;
  why?: string | null;
  notes?: string | null;
};

function tnFor(ctx: PromptContext, opts?: OutreachPromptOptions) {
  return opts?.tnReminder ?? wantsTnReminder(ctx.profile?.workAuthorization, { tnReminder: ctx.profile?.tnReminder });
}

/** How to find contacts and draft, without the run/queue steps. The Daily run's Part C uses this for outreach items. */
export function outreachHowTo(ctx: PromptContext, opts?: OutreachPromptOptions) {
  return joinSections(FINDING_CONTACTS, strategySection(ctx.profile, tnFor(ctx, opts)), DRAFTING, NETWORKING).trim();
}

/** The queue-driven Outreach prompt: drafts for every lead the user clicked "Draft outreach" on. */
export function buildOutreachPrompt(ctx: PromptContext, opts?: OutreachPromptOptions) {
  return joinSections(
    `# Job Hunt Copilot: outreach drafts\n\nToday is ${ctx.today}. The user queued leads they want outreach for. For each one, find the right people from public sources and draft messages for the user to review and send themselves. **Never send anything.**`,
    HARD_RULES,
    profileSection(ctx.profile),
    itemsSection(["outreach", "research_company"]),
    FINDING_CONTACTS,
    strategySection(ctx.profile, tnFor(ctx, opts)),
    DRAFTING,
    NETWORKING,
    connectionSection(ctx.appUrl),
  );
}

/** Networking mode: only research_company items (people to know with no open role). */
export function buildNetworkingPrompt(ctx: PromptContext, opts?: OutreachPromptOptions) {
  return joinSections(
    `# Job Hunt Copilot: networking\n\nToday is ${ctx.today}. The user queued companies they'd like to know people at, even with no open role. Find people from public sources and draft short notes for the user to review and send themselves. **Never send anything.**`,
    HARD_RULES,
    profileSection(ctx.profile),
    itemsSection(["research_company"]),
    FINDING_CONTACTS,
    strategySection(ctx.profile, tnFor(ctx, opts)),
    NETWORKING,
    DRAFTING,
    connectionSection(ctx.appUrl),
  );
}

/** One lead, ready to paste into any AI (the lead's "Copy prompt" button). No queue needed. */
export function buildLeadOutreachPrompt(ctx: PromptContext, lead: OutreachLead, opts?: OutreachPromptOptions) {
  return joinSections(
    `# Job Hunt Copilot: outreach for ${lead.company}\n\nToday is ${ctx.today}. Find the right people at ${lead.company} for the role below from public sources, and draft messages for the user to review and send themselves. **Never send anything.**`,
    HARD_RULES,
    profileSection(ctx.profile),
    leadSection(lead),
    `## Steps

1. \`start_run\` with kind "outreach".
2. \`get_outreach_context\` with leadId \`${lead.id}\`.
3. Find contacts (below) and save them with \`save_contacts\` (leadId \`${lead.id}\`).
4. Write drafts and save them with \`save_outreach_drafts\` (leadId \`${lead.id}\`).
5. \`finish_run\` with a short summary. If you can't reach the app, show the user the contacts (with source links) and drafts in the chat instead.`,
    FINDING_CONTACTS,
    strategySection(ctx.profile, tnFor(ctx, opts)),
    DRAFTING,
    connectionSection(ctx.appUrl),
  );
}

type OutreachPromptDef = PromptDef & {
  /** Same as buildLeadOutreachPrompt; reachable through PROMPTS until the index re-exports this file. */
  buildForLead: typeof buildLeadOutreachPrompt;
};

const outreachDef: OutreachPromptDef = {
  id: "outreach",
  title: "Outreach drafts",
  summary: "Finds people at the companies you queued (public sources, with links) and drafts a LinkedIn note, an after-accept message and a cold email. You send them yourself.",
  build: buildOutreachPrompt,
  buildForLead: buildLeadOutreachPrompt,
};

export const outreachPrompts: PromptDef[] = [
  outreachDef,
  {
    id: "networking",
    title: "Networking",
    summary: "People worth knowing at companies you queued, even with no open role. Drafts short notes for you to send.",
    build: buildNetworkingPrompt,
  },
];
