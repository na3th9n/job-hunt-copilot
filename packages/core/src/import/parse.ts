/**
 * Parses the CSV exports of the owner's Google Sheet (spec §8) into rows ready
 * to save. Pure functions: no database, so they are easy to test.
 *
 * Tabs:
 *   Jobs       → applications
 *   Job leads  → leads
 *   Outreach   → contacts + outreach
 */
import Papa from "papaparse";

import type { ImportKind } from "./labels";

export { IMPORT_KIND_LABELS, type ImportKind } from "./labels";

/** A row the importer couldn't read. `line` is the line number in the CSV (header = 1). */
export type RowError = { line: number; reason: string; preview: string };

export type ApplicationRow = {
  line: number;
  company_name: string;
  position: string;
  date_applied: string | null;
  status: string;
  notes: string | null;
  dedupe_key: string;
};

export type LeadNotes = { what?: string; size?: string; outreach?: string; caveats?: string; posted?: string };

export type LeadRow = {
  line: number;
  company_name: string;
  role_title: string;
  location: string | null;
  track: string | null;
  posted_at: string | null;
  priority_band: number | null;
  status: LeadStatus;
  apply_url: string | null;
  source_url: string | null;
  notes: LeadNotes;
  notes_raw: string | null;
  dedupe_key: string;
};

export type OutreachRow = {
  line: number;
  company_name: string;
  role_title: string | null;
  contact: {
    name: string;
    title: string | null;
    contact_type: ContactType;
    linkedin_url: string | null;
    email: string | null;
    dedupe_key: string;
  };
  channel: OutreachChannel;
  status: OutreachStatus;
  date_sent: string | null;
  follow_up_due: string | null;
  connection_note: string | null;
  follow_up_message: string | null;
  notes: string | null;
  dedupe_key: string;
};

export type ParseResult<T> = {
  kind: ImportKind;
  rows: T[];
  errors: RowError[];
  /** Rows with nothing in them (skipped silently, but counted). */
  blank: number;
  /** Rows that repeat an earlier row in the same file (same company + role + …). */
  duplicatesInFile: number;
};

export type AnyParseResult =
  | ParseResult<ApplicationRow>
  | ParseResult<LeadRow>
  | ParseResult<OutreachRow>;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/** Lower-case, collapse spaces, drop punctuation. Used for dedupe keys and matching. */
export function normalize(s: string | null | undefined): string {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function dedupeKey(...parts: Array<string | null | undefined>): string {
  return parts.map(normalize).join("|");
}

/**
 * Only real web links get through. "https://…" and "http://…" are kept; a bare
 * domain ("www.example.com/jobs") gets "https://" in front; anything else
 * ("javascript:…", "data:…", "file:…", free text) becomes null.
 */
export function safeWebUrl(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  if (!s || /\s/.test(s) || s.length > 2000) return null;
  if (/^https?:\/\/[^/\s]+/i.test(s)) return s;
  if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(\/|$)/i.test(s)) return null;
  return `https://${s}`;
}

const clean = (s: string | undefined): string => (s ?? "").replace(/\u00a0/g, " ").trim();
const orNull = (s: string): string | null => (s === "" ? null : s);

/**
 * Parses a date from the Sheet. Accepts M/D/YYYY (the Sheet's format), M/D/YY
 * and YYYY-MM-DD. Returns "YYYY-MM-DD", null for an empty cell, or "invalid".
 */
export function parseSheetDate(raw: string): string | null | "invalid" {
  const s = clean(raw);
  if (!s) return null;
  let y: number, m: number, d: number;
  let match = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (match) {
    m = Number(match[1]);
    d = Number(match[2]);
    y = Number(match[3]);
    if (y < 100) y += 2000;
  } else if ((match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) {
    y = Number(match[1]);
    m = Number(match[2]);
    d = Number(match[3]);
  } else {
    return "invalid";
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return "invalid";
  if (y < 2000 || y > 2100) return "invalid";
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Header text → a comparable key ("Date Applied" → "dateapplied"). */
const headerKey = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

type Table = { headers: string[]; rows: Array<{ line: number; cells: string[] }> };

function readCsv(text: string): Table {
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { skipEmptyLines: false });
  const all = parsed.data;
  // The first row with any content is the header row.
  let h = 0;
  while (h < all.length && all[h]!.every((c) => clean(c) === "")) h++;
  const headers = (all[h] ?? []).map((c) => clean(c));
  const rows = all.slice(h + 1).map((cells, i) => ({ line: h + 2 + i, cells }));
  // Ignore empty lines at the very end of the file (e.g. the final newline).
  while (rows.length && rows[rows.length - 1]!.cells.every((c) => clean(c) === "")) rows.pop();
  return { headers, rows };
}

/** Finds a column by trying each matcher in turn (exact key first, then "contains"). */
function findColumn(headers: string[], ...candidates: string[]): number {
  const keys = headers.map(headerKey);
  for (const c of candidates) {
    const i = keys.indexOf(c);
    if (i >= 0) return i;
  }
  for (const c of candidates) {
    const i = keys.findIndex((k) => k.includes(c));
    if (i >= 0) return i;
  }
  return -1;
}

const cell = (cells: string[], i: number) => (i >= 0 ? clean(cells[i]) : "");
const preview = (cells: string[]) =>
  cells
    .map((c) => clean(c))
    .filter(Boolean)
    .join(" · ")
    .slice(0, 120);

/** "↳" (or an empty cell after one) means "same company as the row above". */
const SAME_AS_ABOVE = /^(↳|\^|"|〃|same)$/i;

// ---------------------------------------------------------------------------
// Detecting which tab a file came from
// ---------------------------------------------------------------------------

export function detectKind(text: string): ImportKind | null {
  const keys = readCsv(text).headers.map(headerKey);
  const has = (k: string) => keys.some((x) => x.includes(k));
  if (has("contactname") || (has("contact") && has("channel"))) return "outreach";
  if (has("dateapplied") || has("position")) return "applications";
  if (has("priority") || (has("role") && has("link"))) return "leads";
  return null;
}

// ---------------------------------------------------------------------------
// Jobs → applications
// ---------------------------------------------------------------------------

/** Sheet status label → application_statuses.key (see migration 0002). */
const APPLICATION_STATUS: Record<string, string> = {
  applied: "applied",
  "under review": "under_review",
  "in review": "under_review",
  referred: "referred",
  oa: "oa",
  "online assessment": "oa",
  "assessment done": "assessment_done",
  "oa done": "assessment_done",
  "take home": "take_home",
  takehome: "take_home",
  "interview scheduled": "interview_scheduled",
  interview: "interview",
  interviewing: "interview",
  offer: "offer",
  rejected: "rejected",
  "not pursuing": "not_pursuing",
  withdrawn: "not_pursuing",
  incomplete: "incomplete",
  expired: "expired",
};

export function mapApplicationStatus(raw: string): string | null {
  const s = normalize(raw);
  if (!s) return "applied";
  return APPLICATION_STATUS[s] ?? null;
}

const KNOWN_JOBS_HEADERS = ["company", "position", "role", "dateapplied", "date", "notes", "note"];

export function parseApplications(text: string): ParseResult<ApplicationRow> {
  const { headers, rows } = readCsv(text);
  const iCompany = findColumn(headers, "company");
  const iPosition = findColumn(headers, "position", "role", "title");
  const iDate = findColumn(headers, "dateapplied", "date");
  const iNotes = findColumn(headers, "notes", "note");
  // The status column is titled with the owner's name in the Sheet, so: a
  // "status" column if there is one, otherwise the first column we don't know.
  let iStatus = findColumn(headers, "status");
  if (iStatus < 0) {
    iStatus = headers.findIndex((h, i) => h !== "" && !KNOWN_JOBS_HEADERS.includes(headerKey(h)) && ![iCompany, iPosition, iDate, iNotes].includes(i));
  }

  const result: ParseResult<ApplicationRow> = { kind: "applications", rows: [], errors: [], blank: 0, duplicatesInFile: 0 };
  if (iCompany < 0 || iPosition < 0) {
    result.errors.push({ line: 1, reason: "Couldn't find the Company and Position columns", preview: headers.join(", ") });
    return result;
  }
  const seen = new Set<string>();
  let lastCompany = "";
  for (const { line, cells } of rows) {
    if (cells.every((c) => clean(c) === "")) {
      result.blank++;
      continue;
    }
    let company = cell(cells, iCompany);
    if (SAME_AS_ABOVE.test(company)) company = lastCompany;
    const position = cell(cells, iPosition);
    const fail = (reason: string) => result.errors.push({ line, reason, preview: preview(cells) });
    if (!company) {
      fail("No company");
      continue;
    }
    lastCompany = company;
    if (!position) {
      fail("No position");
      continue;
    }
    const date = parseSheetDate(cell(cells, iDate));
    if (date === "invalid") {
      fail(`Can't read the date "${cell(cells, iDate)}" (expected M/D/YYYY)`);
      continue;
    }
    const statusRaw = cell(cells, iStatus);
    const status = mapApplicationStatus(statusRaw);
    if (!status) {
      fail(`Unknown status "${statusRaw}"`);
      continue;
    }
    const key = dedupeKey(company, position, date);
    if (seen.has(key)) {
      result.duplicatesInFile++;
      continue;
    }
    seen.add(key);
    result.rows.push({
      line,
      company_name: company,
      position,
      date_applied: date,
      status,
      notes: orNull(cell(cells, iNotes)),
      dedupe_key: key,
    });
  }
  return result;
}

// ---------------------------------------------------------------------------
// Job leads → leads
// ---------------------------------------------------------------------------

export type LeadStatus = "not_applied" | "applied" | "skipped" | "closed" | "expired" | "pending";

const LEAD_STATUS: Record<string, LeadStatus> = {
  "": "not_applied",
  "not applied": "not_applied",
  new: "not_applied",
  applied: "applied",
  skipped: "skipped",
  skip: "skipped",
  closed: "closed",
  expired: "expired",
  pending: "pending",
  hold: "pending",
  "on hold": "pending",
};

export function mapLeadStatus(raw: string): LeadStatus | null {
  return LEAD_STATUS[normalize(raw)] ?? null;
}

/**
 * Splits notes written as "WHAT: … SIZE: … OUTREACH: …" into parts. Labels may
 * be separated by new lines, "|", "||" or nothing. Text before the first label
 * counts as WHAT. Returns {} when there are no labels (the raw text is kept anyway).
 */
export function parseLeadNotes(raw: string): LeadNotes {
  const text = clean(raw);
  const re = /\b(WHAT|SIZE|OUTREACH|CAVEATS?)\s*:/gi;
  const marks = [...text.matchAll(re)];
  if (marks.length === 0) return {};
  const out: LeadNotes = {};
  const put = (label: string, value: string) => {
    const v = value.replace(/^[\s|;,.–—-]+|[\s|;,–—-]+$/g, "").trim();
    if (!v) return;
    const k = label.toLowerCase().startsWith("caveat") ? "caveats" : (label.toLowerCase() as keyof LeadNotes);
    out[k] = out[k] ? `${out[k]} ${v}` : v;
  };
  const before = text.slice(0, marks[0]!.index);
  if (before.trim()) put("what", before);
  marks.forEach((m, i) => {
    const start = m.index! + m[0].length;
    const end = i + 1 < marks.length ? marks[i + 1]!.index! : text.length;
    put(m[1]!, text.slice(start, end));
  });
  return out;
}

export function parseLeads(text: string): ParseResult<LeadRow> {
  const { headers, rows } = readCsv(text);
  const iPriority = findColumn(headers, "priority");
  const iCompany = findColumn(headers, "company");
  const iRole = findColumn(headers, "role", "position", "title");
  const iLocation = findColumn(headers, "location");
  const iTrack = findColumn(headers, "track");
  const iPosted = findColumn(headers, "posted");
  const iNotes = findColumn(headers, "companyoutreachnotes", "notes");
  const iLink = findColumn(headers, "link", "url", "applyurl");
  const iStatus = findColumn(headers, "status");

  const result: ParseResult<LeadRow> = { kind: "leads", rows: [], errors: [], blank: 0, duplicatesInFile: 0 };
  // "company" also matches "Company & outreach notes"; make sure we picked the real one.
  const companyIsNotes = iCompany === iNotes;
  if (iCompany < 0 || iRole < 0 || companyIsNotes) {
    result.errors.push({ line: 1, reason: "Couldn't find the Company and Role columns", preview: headers.join(", ") });
    return result;
  }
  const seen = new Set<string>();
  let lastCompany = "";
  for (const { line, cells } of rows) {
    if (cells.every((c) => clean(c) === "")) {
      result.blank++;
      continue;
    }
    const fail = (reason: string) => result.errors.push({ line, reason, preview: preview(cells) });
    let company = cell(cells, iCompany);
    if (SAME_AS_ABOVE.test(company)) company = lastCompany;
    const role = cell(cells, iRole);
    if (!company) {
      fail("No company");
      continue;
    }
    lastCompany = company;
    if (!role) {
      fail("No role");
      continue;
    }
    const priorityRaw = cell(cells, iPriority);
    let priority: number | null = null;
    if (priorityRaw) {
      const p = Number(priorityRaw.replace(/^p/i, ""));
      if (![1, 2, 3].includes(p)) {
        fail(`Priority "${priorityRaw}" isn't 1, 2 or 3`);
        continue;
      }
      priority = p;
    }
    const statusRaw = cell(cells, iStatus);
    const status = mapLeadStatus(statusRaw);
    if (!status) {
      fail(`Unknown status "${statusRaw}"`);
      continue;
    }
    const notesRaw = cell(cells, iNotes);
    const notes = parseLeadNotes(notesRaw);
    // "Posted" may be a date or free text ("2d ago"). Keep free text in the notes.
    const postedRaw = cell(cells, iPosted);
    const postedDate = parseSheetDate(postedRaw);
    let postedAt: string | null = null;
    if (postedDate === "invalid") notes.posted = postedRaw;
    else if (postedDate) postedAt = `${postedDate}T12:00:00Z`;

    const location = orNull(cell(cells, iLocation));
    const key = dedupeKey(company, role, location);
    if (seen.has(key)) {
      result.duplicatesInFile++;
      continue;
    }
    seen.add(key);
    const rawLink = orNull(cell(cells, iLink));
    const link = safeWebUrl(rawLink);
    if (rawLink && !link) notes.caveats = [notes.caveats, "Link in the Sheet wasn't a web address, so it was left out."].filter(Boolean).join(" ");
    result.rows.push({
      line,
      company_name: company,
      role_title: role,
      location,
      track: orNull(cell(cells, iTrack)),
      posted_at: postedAt,
      priority_band: priority,
      status,
      apply_url: link,
      source_url: link,
      notes,
      notes_raw: orNull(notesRaw),
      dedupe_key: key,
    });
  }
  return result;
}

// ---------------------------------------------------------------------------
// Outreach → contacts + outreach
// ---------------------------------------------------------------------------

export type ContactType = "founder" | "engineer" | "alum_engineer" | "hiring_manager" | "recruiter" | "friend" | "other";
export type OutreachChannel = "linkedin" | "email" | "event" | "intro";
export type OutreachStatus = "to_find" | "drafted" | "ready_to_send" | "sent" | "replied" | "follow_up_due" | "closed";

export function mapContactType(raw: string): ContactType {
  const s = normalize(raw);
  if (s.includes("founder") || s === "ceo" || s === "cto") return "founder";
  if (s.includes("alum")) return "alum_engineer";
  if (s.includes("hiring")) return "hiring_manager";
  if (s.includes("recruit") || s.includes("talent")) return "recruiter";
  if (s.includes("friend")) return "friend";
  if (s.includes("engineer") || s.includes("developer")) return "engineer";
  return "other";
}

export function mapChannel(raw: string, contactValue: string): OutreachChannel | null {
  const s = normalize(raw);
  if (!s) return /@/.test(contactValue) && !/linkedin/i.test(contactValue) ? "email" : "linkedin";
  if (s.includes("linkedin")) return "linkedin";
  if (s.includes("email") || s.includes("mail")) return "email";
  if (s.includes("event")) return "event";
  if (s.includes("intro") || s.includes("referral")) return "intro";
  return null;
}

const OUTREACH_STATUS: Array<[RegExp, OutreachStatus]> = [
  [/^(to find|find|todo|to do)$/, "to_find"],
  [/^(draft|drafted|not sent)$/, "drafted"],
  [/^(ready|ready to send)$/, "ready_to_send"],
  [/^(follow up|follow up due|needs follow up)$/, "follow_up_due"],
  [/^(replied|responded|reply|accepted|connected)$/, "replied"],
  [/^(sent|requested|pending|awaiting|waiting|no reply yet)$/, "sent"],
  [/^(closed|done|declined|no response|no reply|ghosted|dead)$/, "closed"],
];

export function mapOutreachStatus(raw: string, dateSent: string | null): OutreachStatus | null {
  const s = normalize(raw);
  if (!s) return dateSent ? "sent" : "drafted";
  for (const [re, status] of OUTREACH_STATUS) if (re.test(s)) return status;
  return null;
}

/**
 * Splits "NOTE: … || AFTER ACCEPT: …" (spec §8). Unlabelled first part counts
 * as the connection note, an unlabelled second part as the follow-up message.
 */
export function splitOutreachNotes(raw: string): { connectionNote: string | null; followUp: string | null } {
  const parts = clean(raw)
    .split("||")
    .map((p) => p.trim())
    .filter(Boolean);
  let connectionNote: string | null = null;
  let followUp: string | null = null;
  const rest: string[] = [];
  for (const p of parts) {
    const after = p.match(/^AFTER[\s-]*ACCEPT\s*:\s*/i);
    const note = p.match(/^(CONNECTION\s+)?NOTE\s*:\s*/i);
    if (after) followUp = p.slice(after[0].length).trim() || null;
    else if (note) connectionNote = p.slice(note[0].length).trim() || null;
    else rest.push(p);
  }
  if (!connectionNote && rest.length) connectionNote = rest.shift()!;
  if (!followUp && rest.length) followUp = rest.shift()!;
  return { connectionNote, followUp };
}

export function parseOutreach(text: string): ParseResult<OutreachRow> {
  const { headers, rows } = readCsv(text);
  const iCompany = findColumn(headers, "company");
  const iRole = findColumn(headers, "role", "position");
  const iName = findColumn(headers, "contactname", "name");
  const iTitle = findColumn(headers, "contacttitle", "title");
  const iType = findColumn(headers, "contacttype", "type");
  const iChannel = findColumn(headers, "channel");
  const iHandle = findColumn(headers, "linkedinurlemail", "linkedin", "email", "url");
  const iSent = findColumn(headers, "datesent", "sent");
  const iDue = findColumn(headers, "followupdue", "followup");
  const iStatus = findColumn(headers, "status");
  const iNotes = findColumn(headers, "notes", "note");

  const result: ParseResult<OutreachRow> = { kind: "outreach", rows: [], errors: [], blank: 0, duplicatesInFile: 0 };
  if (iCompany < 0 || iName < 0) {
    result.errors.push({ line: 1, reason: "Couldn't find the Company and Contact name columns", preview: headers.join(", ") });
    return result;
  }
  const seen = new Set<string>();
  let lastCompany = "";
  for (const { line, cells } of rows) {
    if (cells.every((c) => clean(c) === "")) {
      result.blank++;
      continue;
    }
    const fail = (reason: string) => result.errors.push({ line, reason, preview: preview(cells) });
    let company = cell(cells, iCompany);
    if (SAME_AS_ABOVE.test(company)) company = lastCompany;
    const name = cell(cells, iName);
    if (!company) {
      fail("No company");
      continue;
    }
    lastCompany = company;
    if (!name) {
      fail("No contact name");
      continue;
    }
    const handle = cell(cells, iHandle);
    const channel = mapChannel(cell(cells, iChannel), handle);
    if (!channel) {
      fail(`Unknown channel "${cell(cells, iChannel)}"`);
      continue;
    }
    const sent = parseSheetDate(cell(cells, iSent));
    if (sent === "invalid") {
      fail(`Can't read the date sent "${cell(cells, iSent)}"`);
      continue;
    }
    const due = parseSheetDate(cell(cells, iDue));
    if (due === "invalid") {
      fail(`Can't read the follow-up date "${cell(cells, iDue)}"`);
      continue;
    }
    const statusRaw = cell(cells, iStatus);
    const status = mapOutreachStatus(statusRaw, sent);
    if (!status) {
      fail(`Unknown status "${statusRaw}"`);
      continue;
    }
    // "LinkedIn URL / email" may hold either or both.
    const bits = handle.split(/[\s,;]+|\s\/\s/).filter(Boolean);
    const linkedin = safeWebUrl(bits.find((b) => /linkedin\.com/i.test(b)));
    const email = bits.find((b) => /^[^@\s/]+@[^@\s/]+\.[a-z]{2,}$/i.test(b)) ?? null;

    const role = orNull(cell(cells, iRole));
    const notesRaw = cell(cells, iNotes);
    const { connectionNote, followUp } = splitOutreachNotes(notesRaw);
    const key = dedupeKey(company, name, channel, role);
    if (seen.has(key)) {
      result.duplicatesInFile++;
      continue;
    }
    seen.add(key);
    result.rows.push({
      line,
      company_name: company,
      role_title: role,
      contact: {
        name,
        title: orNull(cell(cells, iTitle)),
        contact_type: mapContactType(cell(cells, iType)),
        linkedin_url: linkedin,
        email,
        dedupe_key: dedupeKey(company, name),
      },
      channel,
      status,
      date_sent: sent,
      follow_up_due: due,
      connection_note: connectionNote,
      follow_up_message: followUp,
      notes: orNull(notesRaw),
      dedupe_key: key,
    });
  }
  return result;
}

export function parseImport(text: string, kind: ImportKind): AnyParseResult {
  if (kind === "applications") return parseApplications(text);
  if (kind === "leads") return parseLeads(text);
  return parseOutreach(text);
}
