/**
 * Application tracking (spec §3.1, Milestone 6). The user's own AI reads
 * their Gmail with its own access and sends back only message ids and short
 * summaries. The app matches each email to an application and updates it.
 * Hard rule: the app never accepts email bodies; anything that looks like one
 * is refused.
 */
import type postgres from "postgres";
import { z } from "zod";
import { dedupeKey } from "../../import/parse";
import { notify } from "../../notify";
import {
  EMAIL_KINDS,
  EVENT_TYPE,
  KIND_LABELS,
  MAX_SUMMARY,
  POSITION_MATCH,
  buildAliasMap,
  companyKey,
  looksLikeEmailBody,
  matchApplication,
  nextStatus,
  normalizeCompany,
  positionSimilarity,
  type AliasMap,
  type EmailKind,
} from "../../tracking";
import { bumpRunCounts } from "../runs";
import { ToolError, defineTool } from "../types";

type AppRow = {
  id: string;
  company_name: string;
  position: string;
  status: string;
  is_terminal: boolean;
  date_applied: string | null;
  lead_id: string | null;
  last_activity_at: Date | null;
};

// Text in, Date out. A bare z.coerce.date() has no JSON Schema form, which breaks the connector's tool list.
const DateInput = z.string().pipe(z.coerce.date());

const EmailEvent = z.object({
  gmailMessageId: z.string().trim().min(1).max(200),
  receivedAt: DateInput,
  kind: z.enum(EMAIL_KINDS),
  company: z.string().trim().min(1).max(120).regex(/^[^\r\n]*$/, "one line only"),
  position: z.string().trim().max(200).regex(/^[^\r\n]*$/, "one line only").optional().nullable(),
  fromLabel: z.string().trim().max(200).optional().nullable(),
  summary: z.string().trim().min(1).max(20000),
  applicationId: z.uuid().optional().nullable(),
  needsReply: z.boolean().optional(),
});
type EmailEvent = z.infer<typeof EmailEvent>;

export type EventResult = {
  gmailMessageId: string;
  result: "matched" | "created" | "unmatched" | "duplicate";
  applicationId?: string;
  statusChange?: { from: string; to: string };
  reason?: string;
  inbox?: boolean;
  leadUpdated?: "applied" | "closed";
};

/** "Recruiter <jane@acme.com>" → "Recruiter". The app doesn't need addresses. */
function cleanFromLabel(s: string | null | undefined): string | null {
  if (!s) return null;
  const t = s
    .replace(/<[^>]*>/g, "")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return t || null;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** True when `day` (YYYY-MM-DD) is more than `days` before `at`. */
const olderThanDays = (day: string | null, at: Date, days: number) => !!day && at.getTime() - new Date(`${day}T00:00:00Z`).getTime() > days * 86_400_000;

async function loadApps(tx: postgres.TransactionSql): Promise<AppRow[]> {
  return (await tx`
    select a.id, a.company_name, a.position, a.status, coalesce(s.is_terminal, false) as is_terminal,
           a.date_applied::text as date_applied, a.lead_id, a.last_activity_at
    from public.applications a left join public.application_statuses s on s.key = a.status`) as unknown as AppRow[];
}

async function loadAliases(tx: postgres.TransactionSql): Promise<AliasMap> {
  const rows = await tx`select alias, company_name from public.company_aliases`;
  return buildAliasMap(rows as unknown as Array<{ alias: string; company_name: string }>);
}

/** An open lead for the same company and role (for "mark the lead applied / closed"). */
async function findLead(tx: postgres.TransactionSql, e: { company: string; position?: string | null }, aliases: AliasMap, statuses: string[]) {
  if (!e.position) return null;
  const key = companyKey(e.company, aliases);
  const leads = await tx`select id, company_name, role_title from public.leads where status = any(${statuses}::public.lead_status[])`;
  let best: { id: string; company_name: string; s: number } | null = null;
  for (const l of leads) {
    if (companyKey(l.company_name as string, aliases) !== key) continue;
    const s = positionSimilarity(e.position, l.role_title as string);
    if (s >= POSITION_MATCH && (!best || s > best.s)) best = { id: l.id as string, company_name: l.company_name as string, s };
  }
  return best;
}

async function addEvent(tx: postgres.TransactionSql, userId: string, appId: string, e: EmailEvent, summary: string) {
  const type = EVENT_TYPE[e.kind];
  if (!type) return false;
  const res = await tx`
    insert into public.application_events (user_id, application_id, type, occurred_at, gmail_message_id, summary)
    values (${userId}, ${appId}, ${type}, ${e.receivedAt}, ${e.gmailMessageId}, ${summary})
    on conflict (user_id, gmail_message_id) do nothing returning id`;
  return res.length > 0;
}

async function touch(tx: postgres.TransactionSql, appId: string, at: Date) {
  await tx`update public.applications set last_activity_at = greatest(coalesce(last_activity_at, ${at}), ${at}) where id = ${appId}`;
}

async function addInbox(tx: postgres.TransactionSql, userId: string, e: EmailEvent, summary: string, fromLabel: string | null, appId: string | null) {
  const res = await tx`
    insert into public.inbox_items (user_id, gmail_message_id, received_at, from_label, company_name, summary, application_id)
    values (${userId}, ${e.gmailMessageId}, ${e.receivedAt}, ${fromLabel}, ${e.company}, ${summary}, ${appId})
    on conflict (user_id, gmail_message_id) do nothing returning id`;
  if (res.length) {
    await notify(tx, {
      userId,
      kind: "needs_reply",
      title: `Reply needed: ${fromLabel ?? e.company}`,
      body: summary,
      link: "/inbox",
      dedupeKey: `needs_reply:${e.gmailMessageId}`,
    });
  }
  return res.length > 0;
}

/** Records one email. Runs inside the batch's transaction. */
async function recordOne(tx: postgres.TransactionSql, userId: string, e: EmailEvent, apps: AppRow[], aliases: AliasMap): Promise<EventResult> {
  const base = { gmailMessageId: e.gmailMessageId };
  const [seen] = await tx`
    select 1 from public.application_events where gmail_message_id = ${e.gmailMessageId}
    union all select 1 from public.inbox_items where gmail_message_id = ${e.gmailMessageId} limit 1`;
  if (seen) return { ...base, result: "duplicate" };

  const summary = e.summary.replace(/\s+/g, " ").trim();
  const fromLabel = cleanFromLabel(e.fromLabel);
  const wantsInbox = e.kind === "needs_reply" || e.needsReply === true;

  // 1. Which application is it about?
  let app: AppRow | null = null;
  let reason = "";
  if (e.applicationId) {
    app = apps.find((a) => a.id === e.applicationId) ?? null;
    if (!app) reason = "applicationId not found; matched by company instead. ";
  }
  if (!app) {
    // A confirmation never lands on a closed application from an earlier cycle
    // (re-applying to "New Grad 2027" after "New Grad 2026" was rejected): it adds a new one.
    const pool = e.kind === "confirmation" ? apps.filter((a) => !a.is_terminal || !olderThanDays(a.date_applied, e.receivedAt, 60)) : apps;
    const m = matchApplication({ company: e.company, position: e.position }, pool, aliases);
    if (m.kind === "matched") app = m.app;
    else reason += m.reason;
  }

  // 2. A confirmation for a role not tracked yet → add the application (and mark its lead applied).
  if (!app && e.kind === "confirmation") {
    if (!e.position) return { ...base, result: "unmatched", reason: `${reason} Send the position so the application can be added.`.trim() };
    const lead = await findLead(tx, e, aliases, ["not_applied", "pending"]);
    const company = lead?.company_name ?? e.company;
    const date = isoDay(e.receivedAt);
    const [created] = await tx`
      insert into public.applications (user_id, company_name, position, date_applied, status, notes, last_activity_at, dedupe_key, lead_id)
      values (${userId}, ${company}, ${e.position}, ${date}, 'applied', 'Added from email', ${e.receivedAt},
              ${dedupeKey(company, e.position, date)}, ${lead?.id ?? null})
      on conflict (user_id, dedupe_key) do nothing returning id`;
    if (!created) return { ...base, result: "duplicate", reason: "That application is already tracked." };
    const newApp: AppRow = {
      id: created.id as string,
      company_name: company,
      position: e.position,
      status: "applied",
      is_terminal: false,
      date_applied: date,
      lead_id: lead?.id ?? null,
      last_activity_at: e.receivedAt,
    };
    apps.push(newApp);
    await addEvent(tx, userId, newApp.id, e, summary);
    if (lead) await tx`update public.leads set status = 'applied', status_changed_at = now() where id = ${lead.id}`;
    if (wantsInbox) await addInbox(tx, userId, e, summary, fromLabel, newApp.id);
    await notify(tx, {
      userId,
      kind: "new_application",
      title: `Added from email: ${company} · ${e.position}`,
      body: summary,
      link: "/applications",
      dedupeKey: `new_application:${e.gmailMessageId}`,
    });
    return { ...base, result: "created", applicationId: newApp.id, ...(lead ? { leadUpdated: "applied" as const } : {}), ...(wantsInbox ? { inbox: true } : {}) };
  }

  // 3. No application. A rejection can still close a matching lead; a reply request still goes to the Inbox.
  if (!app) {
    let leadUpdated: "closed" | undefined;
    if (e.kind === "rejection") {
      const lead = await findLead(tx, e, aliases, ["not_applied", "pending", "applied"]);
      if (lead) {
        await tx`update public.leads set status = 'closed', status_changed_at = now() where id = ${lead.id}`;
        leadUpdated = "closed";
      }
    }
    const inbox = wantsInbox ? await addInbox(tx, userId, e, summary, fromLabel, null) : false;
    return { ...base, result: "unmatched", reason: reason.trim(), ...(leadUpdated ? { leadUpdated } : {}), ...(inbox ? { inbox } : {}) };
  }

  // 4. Matched: dated event, status change, last activity, lead, inbox.
  await addEvent(tx, userId, app.id, e, summary);
  await touch(tx, app.id, e.receivedAt);
  const out: EventResult = { ...base, result: "matched", applicationId: app.id };

  let autoRejected = false;
  if (app.status === "rejected") {
    const [row] = await tx`
      select bool_or(type = 'auto_rejected') as auto, bool_or(type = 'rejection') as real
      from public.application_events where application_id = ${app.id}`;
    autoRejected = !!row?.auto && !row?.real;
  }
  const to = nextStatus(app.status, e.kind as EmailKind, { autoRejected });
  if (to) {
    await tx`update public.applications set status = ${to} where id = ${app.id}`;
    out.statusChange = { from: app.status, to };
    await notify(tx, {
      userId,
      kind: "status_change",
      title: `${app.company_name} · ${app.position}: ${KIND_LABELS[e.kind as EmailKind]}`,
      body: summary,
      link: "/applications",
      dedupeKey: `status_change:${e.gmailMessageId}`,
    });
    app.status = to;
    app.is_terminal = ["rejected", "offer", "not_pursuing", "expired"].includes(to);
  }
  if (e.kind === "confirmation" && !app.date_applied) {
    const date = isoDay(e.receivedAt);
    await tx`update public.applications set date_applied = ${date} where id = ${app.id}`;
    app.date_applied = date;
  }
  if (e.kind === "rejection" && app.lead_id) {
    const res = await tx`update public.leads set status = 'closed', status_changed_at = now() where id = ${app.lead_id} and status <> 'closed' returning id`;
    if (res.length) out.leadUpdated = "closed";
  }
  if (wantsInbox && (await addInbox(tx, userId, e, summary, fromLabel, app.id))) out.inbox = true;
  return out;
}

export const trackingTools = [
  defineTool({
    name: "get_applications",
    title: "Get my applications",
    description:
      "Returns the user's applications as a compact list (id, company, position, status, date applied, last activity) plus their company aliases (e.g. twitch → Amazon) and when the last tracking run finished. Use it to match emails before calling record_email_events. Pass `since` (a date) to get only applications added or active since then.",
    readOnly: true,
    input: z.object({ since: DateInput.optional() }),
    async handler({ tx }, { since }) {
      const apps = since
        ? await tx`
            select id, company_name, position, status, date_applied::text as date_applied, last_activity_at
            from public.applications
            where created_at >= ${since} or last_activity_at >= ${since} or date_applied >= ${isoDay(since)}
            order by coalesce(last_activity_at, created_at) desc limit 2000`
        : await tx`
            select id, company_name, position, status, date_applied::text as date_applied, last_activity_at
            from public.applications order by coalesce(last_activity_at, created_at) desc limit 2000`;
      const aliases = await tx`select alias, company_name from public.company_aliases order by alias`;
      const [lastRun] = await tx`
        select finished_at from public.runs where type in ('tracking', 'daily') and status = 'succeeded' and finished_at is not null
        order by finished_at desc limit 1`;
      return {
        applications: apps.map((a) => ({
          id: a.id,
          company: a.company_name,
          position: a.position,
          status: a.status,
          dateApplied: a.date_applied,
          lastActivity: a.last_activity_at,
        })),
        aliases: aliases.map((a) => ({ alias: a.alias, company: a.company_name })),
        lastTrackingRunAt: lastRun?.finished_at ?? null,
      };
    },
  }),
  defineTool({
    name: "record_email_events",
    title: "Record job emails",
    description: `Records what job emails said (up to 100 at once). For each email give only: gmailMessageId, receivedAt, kind (confirmation | rejection | oa | interview | offer | needs_reply | other), company, position (if known), fromLabel (e.g. "Recruiter at Acme", no addresses), a one-line summary of at most ${MAX_SUMMARY} characters, and applicationId if you matched it with get_applications. Set needsReply: true when a real person is waiting on the user's answer. Never include the email body: text that looks like one is refused. The app updates the matching application's status, adds new applications from confirmations, and lists emails needing a reply on the Inbox page. Sending the same message id twice is safe.`,
    input: z.object({
      runId: z.uuid().optional(),
      events: z.array(EmailEvent).min(1).max(100),
    }),
    async handler({ tx, userId }, { runId, events }) {
      // Hard rule: refuse the whole batch if any summary looks like an email body. Nothing is saved.
      const problems: string[] = [];
      events.forEach((e, i) => {
        const why = looksLikeEmailBody(e.summary);
        if (why) problems.push(`events[${i}] (${e.gmailMessageId}).summary looks like an email body: ${why}`);
        if (e.fromLabel && e.fromLabel.length > 120) problems.push(`events[${i}].fromLabel is too long: send a short label like "Recruiter at Acme"`);
      });
      if (problems.length) {
        throw new ToolError(
          `Refused: the app never stores email bodies. Send only a one-line summary of at most ${MAX_SUMMARY} characters. Nothing was saved. ${problems.slice(0, 5).join("; ")}`,
        );
      }

      const apps = await loadApps(tx);
      const aliases = await loadAliases(tx);
      const results: EventResult[] = [];
      for (const e of events) results.push(await recordOne(tx, userId, e, apps, aliases));

      const count = (r: EventResult["result"]) => results.filter((x) => x.result === r).length;
      await bumpRunCounts(tx, runId, {
        eventsRecorded: results.filter((r) => r.result === "matched" || r.result === "created").length,
        applicationsAdded: count("created"),
        statusChanges: results.filter((r) => r.statusChange).length,
        needsReply: results.filter((r) => r.inbox).length,
        unmatched: count("unmatched"),
        duplicates: count("duplicate"),
      });
      return {
        results,
        totals: { matched: count("matched"), created: count("created"), unmatched: count("unmatched"), duplicate: count("duplicate") },
      };
    },
  }),
  defineTool({
    name: "save_company_alias",
    title: "Save a company alias",
    description:
      "Saves a company alias so emails from one name match applications under another (e.g. alias 'Twitch' → company 'Amazon'). Saving an alias that exists replaces its company.",
    input: z.object({
      alias: z.string().trim().min(1).max(120),
      company: z.string().trim().min(1).max(200),
    }),
    async handler({ tx, userId }, { alias, company }) {
      const a = normalizeCompany(alias);
      if (!a) throw new ToolError("The alias has no letters or digits.");
      if (a === normalizeCompany(company)) throw new ToolError("The alias and the company are the same name.");
      await tx`
        insert into public.company_aliases (user_id, alias, company_name) values (${userId}, ${a}, ${company})
        on conflict (user_id, alias) do update set company_name = excluded.company_name`;
      return { ok: true, alias: a, company };
    },
  }),
];
