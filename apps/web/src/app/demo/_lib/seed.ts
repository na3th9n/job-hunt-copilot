/**
 * The demo's made-up data (M11). Every person, company, address and link here is
 * invented (the repo is public). Dates are relative to "now", so the demo always
 * looks freshly used.
 */
import { DEFAULT_WEIGHTS, SCORE_FACTORS, defaultSearchSettings } from "@jhc/shared";
import type { ApplicationRow, EventRow, StatusRow } from "@/app/(app)/applications/applications-view";
import type { GroupInput } from "@/app/(app)/companies/group";
import type { Shared } from "@/app/(app)/companies/[name]/company-view";
import type { AliasRow, InboxRow } from "@/app/(app)/inbox/inbox-view";
import type { FilteredRow } from "@/app/(app)/leads/filtered/filtered-view";
import type { LeadRow } from "@/app/(app)/leads/leads-view";
import type { JobLink } from "@/app/(app)/leads/paste-link-actions";
import type { ContactRow, OutreachRow } from "@/app/(app)/outreach/outreach-view";
import type { RunRow } from "@/app/(app)/runs/runs-view";
import type { ImportKey } from "@/app/(app)/settings/ai/keys-view";
import type { ProfileData } from "@/app/(app)/settings/profile-form";
import type { Search, Version } from "@/app/(app)/settings/searches/searches-view";
import type { NotificationRow } from "@/app/(app)/today/today-client";

export type QueueItem = {
  id: string;
  kind: "outreach" | "research_company" | "job_link";
  status: JobLink["status"];
  company: string;
  role: string | null;
  leadId: string | null;
  url: string | null;
  note: string | null;
  at: string;
};

export type Pref = { name: string; tierOverride: number | null; locationExempt: boolean; notes: string | null };

export type DemoState = {
  leads: LeadRow[];
  filtered: FilteredRow[];
  applications: ApplicationRow[];
  events: EventRow[];
  inbox: Omit<InboxRow, "application">[];
  aliases: AliasRow[];
  contacts: ContactRow[];
  outreach: OutreachRow[];
  queue: QueueItem[];
  notifications: NotificationRow[];
  digestEmail: boolean;
  runs: RunRow[];
  prefs: Pref[];
  profile: ProfileData;
  searches: Search[];
  versions: Version[];
  keys: ImportKey[];
};

const DEFAULT_BANDS = { band1: 75, band2: 55 };

export const DEMO_USER = { name: "Alex Example", email: "alex@example.com" };

export const STATUSES: StatusRow[] = (
  [
    ["applied", "Applied", 10, false],
    ["under_review", "Under review", 20, false],
    ["referred", "Referred", 25, false],
    ["oa", "OA", 30, false],
    ["assessment_done", "Assessment done", 35, false],
    ["take_home", "Take-home", 40, false],
    ["interview_scheduled", "Interview scheduled", 50, false],
    ["interview", "Interview", 55, false],
    ["offer", "Offer", 60, true],
    ["rejected", "Rejected", 70, true],
    ["not_pursuing", "Not pursuing", 80, true],
    ["incomplete", "Incomplete?", 85, false],
    ["expired", "Expired", 90, true],
  ] as const
).map(([key, label, sort_order, is_terminal]) => ({ key, label, sort_order, is_terminal }));

/** Shared facts about the made-up companies (tier, size, careers page). */
export const COMPANIES: Shared[] = (
  [
    ["Placeholder Labs", 1, "11-50", "Series A", true, "Developer tools that are entirely invented."],
    ["Fictional Maps", 2, "51-200", "Series B", false, "Maps of places that don't exist."],
    ["Sample Payments", 1, "201-500", "Series C", false, "Pretend payment rails."],
    ["Demo Cloudworks", 2, "501-1000", "Public", false, "Cloud hosting, on paper only."],
    ["Madeup Health", 2, "11-50", "Seed", true, "Scheduling software for imaginary clinics."],
    ["Pretend Energy", 3, "51-200", "Series A", false, "Dashboards for make-believe solar farms."],
    ["Nonesuch Data", 3, "11-50", "Seed", true, "A data company nobody has heard of, because it isn't real."],
    ["Imaginary Games", 3, "51-200", "Series A", false, "Games that only exist here."],
  ] as const
).map(([name, tier, size_bucket, stage, is_yc, description]) => ({
  name,
  tier,
  size_bucket,
  stage,
  is_yc,
  yc_batch: is_yc ? "W26" : null,
  careers_url: `https://${slug(name)}.example.com/careers`,
  description,
}));

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function makeSeed(now = new Date()): DemoState {
  const ago = (days: number, hours = 0) => new Date(now.getTime() - (days * 24 + hours) * 3_600_000).toISOString();
  const date = (days: number) => ago(days).slice(0, 10);

  type L = [string, string, string, string, string, LeadRow["status"], number, number, string, string?];
  const rows: L[] = [
    // company, role, location, track, source, status, score, days ago, why, visa note
    ["Placeholder Labs", "Software Engineer, New Grad", "New York, NY", "Full-stack", "yc", "not_applied", 88, 1, "TypeScript and Postgres match your stack; small team, founder replies to applicants."],
    ["Sample Payments", "Backend Engineer I", "Toronto, ON", "Backend", "ats", "not_applied", 84, 0, "Payments work close to your ledger project; top-tier company."],
    ["Fictional Maps", "Junior Full-Stack Developer", "Remote (Canada)", "Full-stack", "simplify", "not_applied", 71, 2, "React front end with a mapping twist; asks for 0–2 years."],
    ["Demo Cloudworks", "Software Engineer I, Platform", "Seattle, WA", "Backend", "ats", "not_applied", 66, 3, "Strong learning environment; location is further down your list.", "Posting says visa support is available."],
    ["Madeup Health", "Founding Engineer (early career)", "New York, NY", "Full-stack", "web", "not_applied", 74, 4, "Would own the whole web app; higher risk, high growth."],
    ["Nonesuch Data", "Data Platform Engineer, Junior", "Boston, MA", "Backend", "yc", "not_applied", 52, 6, "Interesting pipelines, but asks for some Spark experience."],
    ["Pretend Energy", "Frontend Developer", "Vancouver, BC", "Frontend", "csjobs", "pending", 61, 5, "Good fit for your UI work; unclear if they hire new grads."],
    ["Imaginary Games", "Tools Programmer", "Remote (US)", "Full-stack", "web", "not_applied", 43, 9, "Fun product, but mostly C++."],
    ["Sample Payments", "Software Engineer, Early Career", "New York, NY", "Full-stack", "simplify", "applied", 86, 8, "Early-career program at a top-tier company."],
    ["Placeholder Labs", "Developer Experience Engineer", "Remote (Canada)", "Full-stack", "yc", "applied", 79, 12, "Docs and SDK work; you enjoy both."],
    ["Fictional Maps", "Senior Platform Engineer", "Toronto, ON", "Backend", "ats", "skipped", 28, 10, "Asks for 6+ years."],
    ["Demo Cloudworks", "Support Engineer", "Austin, TX", "Backend", "simplify", "expired", 39, 40, "Posting closed."],
  ];
  const leads: LeadRow[] = rows.map(([company, role, location, track, source, status, score, days, why, visa], i) => {
    const band = score >= DEFAULT_BANDS.band1 ? 1 : score >= DEFAULT_BANDS.band2 ? 2 : 3;
    const url = `https://${slug(company)}.example.com/careers/${i + 1}`;
    const totalWeight = SCORE_FACTORS.reduce((n, f) => n + DEFAULT_WEIGHTS[f], 0);
    return {
      id: `lead-${i + 1}`,
      company_name: company,
      role_title: role,
      location,
      track,
      source,
      status,
      priority_band: band,
      score,
      score_breakdown: {
        factors: Object.fromEntries(
          SCORE_FACTORS.map((f, k) => {
            const value = Math.min(1, Math.max(0, Math.round((score / 100 + ((k % 3) - 1) * 0.12) * 100) / 100));
            return [f, { value, weight: DEFAULT_WEIGHTS[f], points: value * DEFAULT_WEIGHTS[f], from: f === "recency" ? ("app" as const) : ("ai" as const) }];
          }),
        ),
        totalWeight,
        score,
        band,
        bands: DEFAULT_BANDS,
      },
      why,
      verified_live_at: status === "expired" ? null : ago(Math.max(0, days - 1)),
      visa_note: visa ?? null,
      experience_req: score < 30 ? "6+ years" : "0–2 years",
      comp_range: i % 3 === 0 ? "$95k–$120k" : null,
      posted_at: date(days + 1),
      created_at: ago(days, i),
      status_changed_at: ago(days),
      apply_url: url,
      source_url: url,
      notes: { what: COMPANIES.find((c) => c.name === company)?.description ?? "", size: COMPANIES.find((c) => c.name === company)?.size_bucket ?? "" },
      notes_raw: null,
    };
  });

  const apps: Array<[string, string, string, number, string | null, string | null]> = [
    // company, position, status, days since applied, notes, lead id
    ["Sample Payments", "Software Engineer, Early Career", "oa", 8, "Assessment link expires Friday.", "lead-9"],
    ["Placeholder Labs", "Developer Experience Engineer", "interview_scheduled", 12, "Intro call with Sam booked.", "lead-10"],
    ["Fictional Maps", "Software Engineer, New Grad", "under_review", 18, null, null],
    ["Demo Cloudworks", "Cloud Engineer I", "applied", 3, null, null],
    ["Madeup Health", "Junior Web Developer", "referred", 6, "Referred by Jordan.", null],
    ["Pretend Energy", "Software Developer", "rejected", 34, null, null],
    ["Nonesuch Data", "Data Engineer, New Grad", "rejected", 45, null, null],
    ["Imaginary Games", "Gameplay Programmer Intern", "not_pursuing", 50, "Wanted full-time instead.", null],
  ];
  const applications: ApplicationRow[] = apps.map(([company_name, position, status, days, notes, lead_id], i) => ({
    id: `app-${i + 1}`,
    company_name,
    position,
    date_applied: date(days),
    status,
    notes,
    last_activity_at: ago(Math.max(0, days - 4)),
    created_at: ago(days),
    lead_id,
  }));
  const ev = (n: number, app: string, type: string, days: number, summary: string): EventRow => ({ id: `ev-${n}`, application_id: app, type, occurred_at: ago(days), summary });
  const events = [
    ev(1, "app-1", "confirmation", 8, "Sample Payments received your application."),
    ev(2, "app-1", "oa", 2, "Invited to a 90-minute online assessment."),
    ev(3, "app-2", "confirmation", 12, "Application received."),
    ev(4, "app-2", "interview", 1, "Sam proposed a 30-minute intro call on Thursday."),
    ev(5, "app-3", "confirmation", 18, "Application received."),
    ev(6, "app-6", "rejection", 20, "They went with other candidates."),
    ev(7, "app-7", "auto_rejected", 15, "No reply after 30 days, so assumed rejected."),
  ];

  const inbox: DemoState["inbox"] = [
    { id: "in-1", gmail_message_id: "demo-1", received_at: ago(0, 3), from_label: "Sam Sample (Placeholder Labs)", company_name: "Placeholder Labs", summary: "Asks which time on Thursday works for your intro call.", application_id: "app-2", done_at: null },
    { id: "in-2", gmail_message_id: "demo-2", received_at: ago(1, 5), from_label: "Jordan Placeholder", company_name: "Madeup Health", summary: "Your referrer asks for an updated resume before Friday.", application_id: "app-5", done_at: null },
    { id: "in-3", gmail_message_id: "demo-3", received_at: ago(2), from_label: "Sample Payments Recruiting", company_name: "Sample Payments", summary: "Reminder to finish the online assessment.", application_id: "app-1", done_at: null },
    { id: "in-4", gmail_message_id: "demo-4", received_at: ago(6), from_label: "Casey Fictional", company_name: "Fictional Maps", summary: "Asked whether you can start in June. You replied.", application_id: "app-3", done_at: ago(5) },
  ];

  const contact = (n: number, company_name: string, name: string, title: string, contact_type: string, confirmed: boolean, notes: string): ContactRow => ({
    id: `contact-${n}`,
    company_name,
    name,
    title,
    contact_type,
    linkedin_url: `https://example.com/linkedin/${slug(name)}`,
    email: contact_type === "recruiter" ? `${slug(name)}@example.com` : null,
    source: "ai",
    source_url: `https://${slug(company_name)}.example.com/team`,
    notes,
    confirmed_at: confirmed ? ago(3) : null,
    created_at: ago(n),
  });
  const contacts = [
    contact(1, "Placeholder Labs", "Sam Sample", "Engineering lead", "hiring_manager", true, "Listed as the hiring contact on the team page."),
    contact(2, "Sample Payments", "Riley Madeup", "Software engineer", "alum_engineer", false, "Team page says they studied at Example University."),
    contact(3, "Sample Payments", "Morgan Demo", "Campus recruiter", "recruiter", true, "Runs the early-career program."),
    contact(4, "Fictional Maps", "Casey Fictional", "Founder", "founder", false, "Wrote the posting's intro."),
  ];

  const draft = (n: number, contactN: number, status: OutreachRow["status"], role: string, extra: Partial<OutreachRow>): OutreachRow => ({
    id: `out-${n}`,
    contact_id: `contact-${contactN}`,
    lead_id: null,
    application_id: null,
    role_title: role,
    channel: "linkedin",
    connection_note: null,
    follow_up_message: null,
    email_subject: null,
    email_body: null,
    status,
    date_sent: null,
    follow_up_due: null,
    notes: null,
    created_at: ago(n),
    ...extra,
  });
  const outreach = [
    draft(1, 1, "sent", "Developer Experience Engineer", {
      connection_note: "Hi Sam, I applied for the Developer Experience role. I built a small SDK with docs people actually used, and would love to hear how your team thinks about DX.",
      date_sent: date(9),
      follow_up_due: date(1),
    }),
    draft(2, 2, "drafted", "Software Engineer, Early Career", {
      lead_id: "lead-9",
      connection_note: "Hi Riley, fellow Example University student here. I just applied to Sample Payments and would enjoy hearing what your first year was like.",
      follow_up_message: "Thanks for connecting! If you have 15 minutes, I'd love to ask how your team onboards new engineers.",
    }),
    draft(3, 3, "replied", "Software Engineer, Early Career", {
      channel: "email",
      email_subject: "Early-career application: Alex Example",
      email_body: "Hi Morgan,\n\nI applied to the early-career role last week. My ledger project handles double-entry bookkeeping with tests for every edge case.\n\nThanks,\nAlex",
      date_sent: date(6),
    }),
    draft(4, 4, "drafted", "Junior Full-Stack Developer", {
      lead_id: "lead-3",
      connection_note: "Hi Casey, I liked how you described Fictional Maps' offline mode. I've built something similar with service workers and would love to connect.",
    }),
  ];

  const queue: QueueItem[] = [
    { id: "q-1", kind: "outreach", status: "open", company: "Placeholder Labs", role: "Software Engineer, New Grad", leadId: "lead-1", url: null, note: null, at: ago(0, 2) },
    { id: "q-2", kind: "research_company", status: "done", company: "Sample Payments", role: null, leadId: null, url: null, note: "Found 2 people, both with source links.", at: ago(2) },
    { id: "q-3", kind: "job_link", status: "done", company: "Madeup Health", role: null, leadId: null, url: "https://madeuphealth.example.com/careers/5", note: "Added as a lead.", at: ago(4) },
  ];

  const note = (n: number, kind: string, title: string, body: string | null, link: string, days: number, read = false): NotificationRow => ({
    id: `note-${n}`,
    kind,
    title,
    body,
    link,
    read_at: read ? ago(days) : null,
    created_at: ago(days, n),
  });
  const notifications = [
    note(1, "needs_reply", "Sam Sample is waiting for your reply", "Pick a time for the intro call.", "/inbox", 0),
    note(2, "new_leads", "2 new top leads", "Placeholder Labs and Sample Payments.", "/leads", 0),
    note(3, "follow_up_due", "Follow up with Sam Sample", null, "/outreach", 1),
    note(4, "status_change", "Sample Payments: Applied → OA", null, "/applications", 2, true),
    note(5, "auto_rejected", "Nonesuch Data assumed rejected", "No reply in 30 days.", "/applications", 15, true),
  ];

  const run = (n: number, type: string, days: number, summary: string, counts: Record<string, number>, channel: string): RunRow => ({
    id: `run-${n}`,
    type,
    status: "succeeded",
    steps: [],
    started_at: ago(days, 2),
    finished_at: ago(days, 1),
    summary,
    errors: [],
    created_at: ago(days, 2),
    channel,
    counts,
    last_activity_at: ago(days, 1),
  });
  const runs = [
    run(1, "daily", 0, "4 new leads, 2 emails recorded, 1 follow-up due.", { leadsAdded: 4, filteredOut: 7, emailsRecorded: 2 }, "connector"),
    run(2, "fetch", 0, "12 new postings saved for your AI to judge.", { postingsAdded: 12 }, "app"),
    run(3, "job_search", 0.75, "3 new leads, 5 filtered out.", { leadsAdded: 3, filteredOut: 5 }, "connector"),
    run(4, "tracking", 0.75, "Read 6 emails; 1 application moved to OA.", { emailsRecorded: 6 }, "connector"),
    run(5, "outreach", 2, "Found 2 contacts at Sample Payments and wrote drafts.", { contactsSaved: 2, draftsSaved: 2 }, "upload"),
  ];

  const filtered: FilteredRow[] = (
    [
      ["Fictional Maps", "Staff Engineer", "Needs 8+ years of experience", "ats"],
      ["Pretend Energy", "Summer Intern", "Internship, and you're looking for full-time", "simplify"],
      ["Demo Cloudworks", "Software Engineer (Berlin)", "Location is outside your list", "ats"],
      ["Nonesuch Data", "Cleared Systems Engineer", "Requires a security clearance", "web"],
      ["Sample Payments", "Software Engineer, Early Career", "Already tracked", "simplify"],
      ["Imaginary Games", "QA Contractor", "Posting closed (404)", "web"],
    ] as const
  ).map(([company, role, reason, source], i) => ({
    id: `f-${i + 1}`,
    run_id: i < 3 ? "run-1" : "run-3",
    source,
    company,
    role,
    url: `https://${slug(company)}.example.com/careers/f${i + 1}`,
    reason,
    created_at: ago(i < 3 ? 0 : 1, i),
  }));

  const profile: ProfileData = {
    name: DEMO_USER.name,
    school: "Example University",
    gradDate: `${now.getFullYear()}-05-01`,
    visaNotes: "Example note: can work in Canada; needs sponsorship elsewhere.",
    tracks: ["Full-stack", "Backend", "Frontend"],
    strengths: ["Shipping small products end to end", "Clear written explanations"],
    stack: ["TypeScript", "React", "Postgres", "Python"],
    proofPoints: [
      { name: "Ledger app", oneLiner: "A double-entry bookkeeping app with 300 tests.", whenToUse: "Payments or data roles" },
      { name: "Trail maps", oneLiner: "An offline-first map for hikers, used by a campus club.", whenToUse: "Front-end roles" },
    ],
    targetLocations: ["New York", "Toronto", "Remote"],
    excludedIndustries: ["Defense"],
    excludedCompanies: [],
    minComp: 80000,
    startDateConstraints: "Available from June",
    outreachStyle: "Short, specific and friendly. One concrete thing I built, one question.",
  };

  const settings = defaultSearchSettings({
    tracks: profile.tracks,
    targetLocations: profile.targetLocations,
    excludedIndustries: profile.excludedIndustries,
    minComp: profile.minComp,
  });
  const main = { ...settings, atsBoards: ["greenhouse/samplepayments", "ashby/fictionalmaps"] };
  const searches: Search[] = [
    { id: "search-1", name: "New-grad full-stack", settings: main, enabled: true, version: 2, created_at: ago(30) },
    { id: "search-2", name: "Backend, remote only", settings: { ...settings, remote: "remote_only" }, enabled: false, version: 1, created_at: ago(20) },
  ];
  const versions: Version[] = [
    { id: "v-2", search_config_id: "search-1", version: 2, settings: { name: "New-grad full-stack", settings: main }, created_at: ago(10) },
    { id: "v-1", search_config_id: "search-1", version: 1, settings: { name: "New-grad full-stack", settings }, created_at: ago(30) },
    { id: "v-3", search_config_id: "search-2", version: 1, settings: { name: "Backend, remote only", settings: searches[1]!.settings }, created_at: ago(20) },
  ];

  return {
    leads,
    filtered,
    applications,
    events,
    inbox,
    aliases: [{ id: "alias-1", alias: "Cloudworks Hosting", company_name: "Demo Cloudworks" }],
    contacts,
    outreach,
    queue,
    notifications,
    digestEmail: true,
    runs,
    prefs: [
      { name: "Placeholder Labs", tierOverride: 1, locationExempt: true, notes: "Would move for this one." },
      { name: "Sample Payments", tierOverride: null, locationExempt: false, notes: null },
    ],
    profile,
    searches,
    versions,
    keys: [
      { id: "key-1", name: "Claude Desktop on my laptop", prefix: "demo_1a2b", created_at: ago(30), last_used_at: ago(0, 2), revoked_at: null },
      { id: "key-2", name: "Old computer", prefix: "demo_9f8e", created_at: ago(90), last_used_at: ago(60), revoked_at: ago(31) },
    ],
  };
}

/** The demo's companies page input, from whatever is in the state now. */
export function groupInput(s: DemoState): GroupInput {
  return {
    leads: s.leads,
    applications: s.applications,
    contacts: s.contacts,
    outreach: s.outreach,
    prefs: s.prefs.map((p) => ({
      tier_override: p.tierOverride,
      location_exempt: p.locationExempt,
      notes: p.notes,
      companies: { name: p.name, tier: COMPANIES.find((c) => c.name === p.name)?.tier ?? null },
    })),
  };
}
