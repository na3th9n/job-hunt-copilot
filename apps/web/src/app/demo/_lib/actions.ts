"use client";
/**
 * In-memory versions of every action the page views use (M11). They change only
 * the demo state in this browser. Nothing here may import a server action, a
 * Supabase client or the database.
 */
import { detectKind, normalize, parseImport, safeWebUrl, type AnyParseResult, type ImportKind } from "@jhc/core";
import { PROMPTS, type PromptContext } from "@jhc/core/prompts";
import { AtsBoard, ProfileInput, SearchConfigName, SearchSettings, defaultSearchSettings } from "@jhc/shared";
import type { AppActions } from "@/components/app-env";
import type { LeadRow } from "@/app/(app)/leads/leads-view";
import { companyKey } from "@/app/(app)/companies/group";
import { DEFAULT_FOLLOW_UP_BUSINESS_DAYS, NOTE_LIMIT, addBusinessDays, type OutreachStatus } from "@/app/(app)/outreach/rules";
import { LEAD_STATUS_LABEL } from "@/lib/labels";
import { getDemo, newId, setDemo } from "./store";
import type { DemoState, Pref, QueueItem } from "./seed";

/** A made-up address, so a prompt copied from the demo can't send anything to the real app. */
export const DEMO_APP_URL = "https://your-app.example.com";

const OFF = "Off in the demo.";
const nowIso = () => new Date().toISOString();
const today = () => nowIso().slice(0, 10);

export function promptContext(s: DemoState = getDemo()): PromptContext {
  const p = s.profile;
  return {
    appUrl: DEMO_APP_URL,
    profile: {
      name: p.name,
      school: p.school,
      gradDate: p.gradDate,
      workAuthorization: p.visaNotes,
      tracks: p.tracks,
      strengths: p.strengths,
      stack: p.stack,
      proofPoints: p.proofPoints,
      targetLocations: p.targetLocations,
      excludedIndustries: p.excludedIndustries,
      excludedCompanies: p.excludedCompanies,
      minComp: p.minComp,
      outreachStyle: p.outreachStyle,
    },
    searches: s.searches.filter((x) => x.enabled).map((x) => ({ id: x.id, name: x.name, settings: SearchSettings.parse(x.settings) })),
    today: today(),
  };
}

const update = <T extends { id: string }>(rows: T[], id: string, patch: Partial<T>) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r));

function enqueue(item: Partial<QueueItem> & Pick<QueueItem, "kind" | "company">) {
  const row: QueueItem = { id: newId("q"), status: "open", role: null, leadId: null, url: null, note: null, at: nowIso(), ...item };
  setDemo((s) => ({ queue: [row, ...s.queue] }));
  return row;
}

const waiting = (q: QueueItem) => q.status === "open" || q.status === "claimed";

const queueState = (q: QueueItem) => ({ id: q.id, status: q.status, note: q.note, at: q.at });

function researchCompany(company: string): { error?: string; already?: boolean } {
  const name = company.trim();
  if (!name) return { error: "Type a company name." };
  if (getDemo().queue.some((q) => q.kind === "research_company" && waiting(q) && companyKey(q.company) === companyKey(name))) return { already: true };
  enqueue({ kind: "research_company", company: name });
  return {};
}

function setPref(name: string, patch: Partial<Pref>) {
  setDemo((s) => {
    const key = companyKey(name);
    const old = s.prefs.find((p) => companyKey(p.name) === key) ?? { name: name.trim(), tierOverride: null, locationExempt: false, notes: null };
    return { prefs: [...s.prefs.filter((p) => companyKey(p.name) !== key), { ...old, ...patch }] };
  });
}

function saveSearchNow(id: string | null, name: string, settings: unknown): { error: string } | { id: string } {
  const n = SearchConfigName.safeParse(name);
  if (!n.success) return { error: n.error.issues[0]!.message };
  const parsed = SearchSettings.safeParse(settings);
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const searchId = id ?? newId("search");
  setDemo((s) => {
    const old = s.searches.find((x) => x.id === searchId);
    const version = (old?.version ?? 0) + 1;
    const row = { id: searchId, name: n.data, settings: parsed.data, enabled: old?.enabled ?? true, version, created_at: old?.created_at ?? nowIso() };
    return {
      searches: old ? update(s.searches, searchId, row) : [...s.searches, row],
      versions: [{ id: newId("v"), search_config_id: searchId, version, settings: { name: n.data, settings: parsed.data }, created_at: nowIso() }, ...s.versions],
    };
  });
  return { id: searchId };
}

/* ---- CSV import: the real parser, run in the browser; the file goes nowhere. ---- */

function parseFile(text: string, kind: ImportKind | null): { error: string } | { parsed: AnyParseResult } {
  const k = kind ?? detectKind(text);
  if (!k) return { error: "Couldn't tell which tab this is. Pick it from the list." };
  try {
    return { parsed: parseImport(text, k) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't read the file." };
  }
}

function preview(parsed: AnyParseResult) {
  const s = getDemo();
  const known = new Set(
    parsed.kind === "leads"
      ? s.leads.map((l) => `${normalize(l.company_name)}|${normalize(l.role_title)}`)
      : parsed.kind === "applications"
        ? s.applications.map((a) => `${normalize(a.company_name)}|${normalize(a.position)}`)
        : s.contacts.map((c) => `${normalize(c.company_name)}|${normalize(c.name)}`),
  );
  const fresh = parsed.rows.filter((r) => {
    const key = "contact" in r ? r.contact.name : "position" in r ? r.position : r.role_title;
    return !known.has(`${normalize(r.company_name)}|${normalize(key)}`);
  });
  return {
    fresh,
    preview: {
      kind: parsed.kind,
      total: parsed.rows.length + parsed.errors.length,
      new: fresh.length,
      alreadyImported: parsed.rows.length - fresh.length,
      duplicatesInFile: parsed.duplicatesInFile,
      blank: parsed.blank,
      errors: parsed.errors,
    },
  };
}

function addImported(rows: Array<AnyParseResult["rows"][number]>) {
  setDemo((s) => {
    const next = { leads: [...s.leads], applications: [...s.applications], contacts: [...s.contacts], outreach: [...s.outreach] };
    for (const r of rows) {
      const at = nowIso();
      if ("contact" in r) {
        const id = newId("contact");
        const c = r.contact;
        next.contacts.unshift({ id, company_name: r.company_name, name: c.name, title: c.title, contact_type: c.contact_type, linkedin_url: c.linkedin_url, email: c.email, source: "import", source_url: null, notes: null, confirmed_at: at, created_at: at });
        next.outreach.unshift({ id: newId("out"), contact_id: id, lead_id: null, application_id: null, role_title: r.role_title, channel: r.channel, connection_note: r.connection_note, follow_up_message: r.follow_up_message, email_subject: null, email_body: null, status: r.status, date_sent: r.date_sent, follow_up_due: r.follow_up_due, notes: r.notes, created_at: at });
      } else if ("position" in r) {
        next.applications.unshift({ id: newId("app"), company_name: r.company_name, position: r.position, date_applied: r.date_applied, status: r.status, notes: r.notes, last_activity_at: null, created_at: at, lead_id: null });
      } else {
        const lead: LeadRow = { id: newId("lead"), company_name: r.company_name, role_title: r.role_title, location: r.location, track: r.track, source: "import", status: r.status, priority_band: r.priority_band, score: null, score_breakdown: null, why: null, verified_live_at: null, visa_note: null, experience_req: null, comp_range: null, posted_at: r.posted_at, created_at: at, status_changed_at: at, apply_url: r.apply_url, source_url: r.source_url, notes: r.notes, notes_raw: r.notes_raw };
        next.leads.unshift(lead);
      }
    }
    return next;
  });
}

export const demoActions: AppActions = {
  /* leads */
  async setLeadStatus(leadId, status) {
    const lead = getDemo().leads.find((l) => l.id === leadId);
    if (!lead || !(status in LEAD_STATUS_LABEL)) return { error: "Couldn't update the lead." };
    setDemo((s) => ({ leads: update(s.leads, leadId, { status, status_changed_at: nowIso() }) }));
    if (status !== "applied") return {};
    const same = getDemo().applications.some(
      (a) => a.lead_id === leadId || (normalize(a.company_name) === normalize(lead.company_name) && normalize(a.position) === normalize(lead.role_title)),
    );
    if (same) return {};
    setDemo((s) => ({
      applications: [
        { id: newId("app"), company_name: lead.company_name, position: lead.role_title, date_applied: today(), status: "applied", notes: null, last_activity_at: nowIso(), created_at: nowIso(), lead_id: leadId },
        ...s.applications,
      ],
    }));
    return { applicationCreated: true };
  },
  async getOutreachState(leadId) {
    const s = getDemo();
    const q = s.queue.find((i) => i.kind === "outreach" && i.leadId === leadId);
    return { state: q ? queueState(q) : null, drafts: s.outreach.filter((o) => o.lead_id === leadId).length };
  },
  async queueOutreach(leadId) {
    const s = getDemo();
    const lead = s.leads.find((l) => l.id === leadId);
    if (!lead) return { error: "Lead not found." };
    const open = s.queue.find((i) => i.kind === "outreach" && i.leadId === leadId && waiting(i));
    if (open) return { already: true, state: queueState(open) };
    return { state: queueState(enqueue({ kind: "outreach", company: lead.company_name, role: lead.role_title, leadId })) };
  },
  async leadOutreachPrompt(leadId) {
    const l = getDemo().leads.find((x) => x.id === leadId);
    const def = PROMPTS.find((p) => p.id === "outreach") as unknown as
      | { buildForLead?: (ctx: PromptContext, lead: { id: string; company: string; role: string; location?: string | null; url?: string | null; why?: string | null }) => string }
      | undefined;
    if (!l || !def?.buildForLead) return { error: "The outreach prompt isn't available." };
    return { prompt: def.buildForLead(promptContext(), { id: l.id, company: l.company_name, role: l.role_title, location: l.location, url: l.apply_url, why: l.why }) };
  },
  async listJobLinks() {
    return getDemo()
      .queue.filter((q) => q.kind === "job_link" && q.status !== "cancelled")
      .map((q) => ({ id: q.id, url: q.url ?? "", status: q.status, note: q.note, createdAt: q.at }));
  },
  async addJobLink(url) {
    const link = safeWebUrl(String(url ?? "").trim());
    if (!link) return { error: "That doesn't look like a web link. It should start with http:// or https://." };
    if (getDemo().queue.some((q) => q.kind === "job_link" && waiting(q) && q.url === link)) return { error: "That link is already waiting for your AI." };
    enqueue({ kind: "job_link", company: "Pasted link", url: link });
    return {};
  },
  async cancelJobLink(id) {
    setDemo((s) => ({ queue: update(s.queue, String(id), { status: "cancelled" }) }));
    return {};
  },
  async checkSourcesNow() {
    if (getDemo().runs.some((r) => r.type === "fetch" && Date.now() - Date.parse(r.created_at) < 120_000)) {
      return { error: "Checked less than 2 minutes ago. Give it a moment." };
    }
    setDemo((s) => ({
      runs: [
        { id: newId("run"), type: "fetch", status: "succeeded", steps: [], started_at: nowIso(), finished_at: nowIso(), summary: "Demo check: 3 made-up postings saved.", errors: [], created_at: nowIso(), channel: "app", counts: { postingsAdded: 3 }, last_activity_at: nowIso() },
        ...s.runs,
      ],
    }));
    return { added: 3, message: "Demo: 3 made-up postings saved for your AI to judge on its next job search." };
  },

  /* applications, inbox */
  async saveApplicationNotes(id, notes) {
    setDemo((s) => ({ applications: update(s.applications, id, { notes: notes.trim() || null }) }));
    return {};
  },
  async setInboxDone(id, done) {
    setDemo((s) => ({ inbox: update(s.inbox, id, { done_at: done ? nowIso() : null }) }));
    return {};
  },
  async saveAlias(input) {
    const { alias, company } = input as { alias: string; company: string };
    if (!alias?.trim() || !company?.trim()) return { error: "Enter both names." };
    setDemo((s) => ({
      aliases: [...s.aliases.filter((a) => normalize(a.alias) !== normalize(alias)), { id: newId("alias"), alias: alias.trim(), company_name: company.trim() }],
    }));
    return {};
  },
  async deleteAlias(id) {
    setDemo((s) => ({ aliases: s.aliases.filter((a) => a.id !== id) }));
    return {};
  },

  /* outreach */
  async confirmContact(contactId, confirmed = true) {
    const confirmedAt = confirmed ? nowIso() : null;
    setDemo((s) => ({ contacts: update(s.contacts, contactId, { confirmed_at: confirmedAt }) }));
    return { confirmedAt };
  },
  async setOutreachStatus(outreachId, status, day = today()) {
    const old = getDemo().outreach.find((o) => o.id === outreachId);
    if (!old) return { error: "Unknown outreach row." };
    let { date_sent, follow_up_due } = old;
    if (status === "sent") {
      date_sent = day;
      follow_up_due = addBusinessDays(day, DEFAULT_FOLLOW_UP_BUSINESS_DAYS);
    } else if (status === "drafted" || status === "ready_to_send" || status === "to_find") {
      date_sent = follow_up_due = null;
    } else if (status === "replied" || status === "closed") {
      follow_up_due = null;
    }
    setDemo((s) => ({ outreach: update(s.outreach, outreachId, { status: status as OutreachStatus, date_sent, follow_up_due }) }));
    return { row: { status, date_sent, follow_up_due } };
  },
  async saveOutreachNotes(outreachId, notes) {
    setDemo((s) => ({ outreach: update(s.outreach, outreachId, { notes: notes.trim() || null }) }));
    return {};
  },
  async saveConnectionNote(outreachId, note) {
    const text = note.trim();
    if (text.length > NOTE_LIMIT) return { error: `The note is ${text.length} characters; LinkedIn allows ${NOTE_LIMIT}.` };
    setDemo((s) => ({ outreach: update(s.outreach, outreachId, { connection_note: text || null, status: "ready_to_send" }) }));
    return {};
  },
  async queueCompanyResearch(company) {
    return researchCompany(company);
  },
  async cancelQueueItem(id) {
    setDemo((s) => ({ queue: update(s.queue, id, { status: "cancelled", at: nowIso() }) }));
    return {};
  },
  async outreachQueuePrompt(mode = "outreach") {
    const def = PROMPTS.find((p) => p.id === mode);
    return def ? { prompt: def.build(promptContext()) } : { error: "The prompt isn't available." };
  },

  /* companies */
  async watchCompany(name) {
    const key = companyKey(name);
    if (!key) return { error: "Type a company name." };
    setPref(name, {});
    return { key };
  },
  async unwatchCompany(key) {
    setDemo((s) => ({ prefs: s.prefs.filter((p) => companyKey(p.name) !== key) }));
    return {};
  },
  async saveCompanyPrefs(name, input) {
    setPref(name, input as Partial<Pref>);
    return {};
  },
  async networkAtCompany(name) {
    return researchCompany(name);
  },
  async addJobBoard(searchId, board) {
    const b = AtsBoard.safeParse(board);
    if (!b.success) return { error: b.error.issues[0]!.message };
    const search = getDemo().searches.find((x) => x.id === searchId);
    if (!search) return { error: "Pick a search." };
    const settings = SearchSettings.parse(search.settings);
    if (settings.atsBoards.includes(b.data)) return { already: true };
    const res = saveSearchNow(search.id, search.name, { ...settings, atsBoards: [...settings.atsBoards, b.data] });
    return "error" in res ? { error: res.error } : {};
  },

  /* settings */
  async saveProfile(input) {
    const p = ProfileInput.safeParse(input);
    if (!p.success) return { error: p.error.issues[0]!.message };
    setDemo(() => ({ profile: p.data }));
    return {};
  },
  async saveSearch(id, name, settings) {
    return saveSearchNow(id, name, settings);
  },
  async newSearch(name) {
    const p = getDemo().profile;
    return saveSearchNow(null, name, defaultSearchSettings({ tracks: p.tracks, targetLocations: p.targetLocations, excludedIndustries: p.excludedIndustries, excludedCompanies: p.excludedCompanies, minComp: p.minComp }));
  },
  async copySearch(id) {
    const x = getDemo().searches.find((s) => s.id === id);
    return x ? saveSearchNow(null, `Copy of ${x.name}`.slice(0, 80), x.settings) : { error: "Search not found." };
  },
  async restoreVersion(versionId) {
    const v = getDemo().versions.find((x) => x.id === versionId);
    return v ? saveSearchNow(v.search_config_id, v.settings.name ?? "Search", v.settings.settings ?? {}) : { error: "Version not found." };
  },
  async setSearchEnabled(id, enabled) {
    setDemo((s) => ({ searches: update(s.searches, id, { enabled }) }));
    return {};
  },
  async deleteSearch(id) {
    setDemo((s) => ({ searches: s.searches.filter((x) => x.id !== id), versions: s.versions.filter((v) => v.search_config_id !== id) }));
    return {};
  },
  async createImportKey(name) {
    if (!name.trim()) return { error: "Give the key a name." };
    const key = "demo-key-not-real-it-opens-nothing";
    setDemo((s) => ({ keys: [{ id: newId("key"), name: name.trim(), prefix: "demo-key", created_at: nowIso(), last_used_at: null, revoked_at: null }, ...s.keys] }));
    return { key };
  },
  async revokeImportKey(id) {
    setDemo((s) => ({ keys: update(s.keys, id, { revoked_at: nowIso() }) }));
    return {};
  },
  async deleteMyData() {
    return { error: `${OFF} There is no account here to delete. Refresh the page to start the demo over.` };
  },

  /* today, runs */
  async markRead(id) {
    setDemo((s) => ({ notifications: update(s.notifications, String(id), { read_at: nowIso() }) }));
    return {};
  },
  async markAllRead() {
    setDemo((s) => ({ notifications: s.notifications.map((n) => ({ ...n, read_at: n.read_at ?? nowIso() })) }));
    return {};
  },
  async setDigestEmail(on) {
    setDemo(() => ({ digestEmail: on === true }));
    return {};
  },
  async runDailyNow() {
    return { summary: "Demo: pretended to tidy old leads and check follow-ups. Nothing to change." };
  },
  async startTestRun() {
    const id = newId("run");
    const names = ["Start", "Work", "Finish"];
    const steps = (done: number) => names.map((name, i) => ({ name, status: i < done ? ("done" as const) : i === done ? ("running" as const) : ("pending" as const), at: null }));
    setDemo((s) => ({
      runs: [{ id, type: "test", status: "running", steps: steps(0), started_at: nowIso(), finished_at: null, summary: null, errors: [], created_at: nowIso(), channel: "app", counts: null, last_activity_at: nowIso() }, ...s.runs],
    }));
    names.forEach((_, i) =>
      setTimeout(
        () =>
          setDemo((s) => ({
            runs: update(s.runs, id, i === names.length - 1 ? { steps: steps(names.length), status: "succeeded", finished_at: nowIso(), summary: "Demo test run finished." } : { steps: steps(i + 1) }),
          })),
        (i + 1) * 700,
      ),
    );
    return {};
  },

  /* import */
  async previewCsv(text, kind) {
    const res = parseFile(text, kind);
    return "error" in res ? { ok: false, error: res.error } : { ok: true, value: preview(res.parsed).preview };
  },
  async importCsv(text, kind) {
    const res = parseFile(text, kind);
    if ("error" in res) return { ok: false, error: res.error };
    const { fresh, preview: p } = preview(res.parsed);
    addImported(fresh);
    return { ok: true, value: { ...p, inserted: fresh.length } };
  },
  async uploadResults() {
    return { ok: false, error: `${OFF} In the real app, this runs your AI's results file against your own data.` };
  },
};
