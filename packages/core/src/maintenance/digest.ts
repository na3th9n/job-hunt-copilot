/**
 * Notifications and the digest email (Milestone 7, spec §3.3, D5).
 * Runs as the server (no AI), so every query filters by user_id itself.
 * The morning cron builds notifications for every user without emailing; the
 * email goes out right after the user's AI finishes its daily run
 * (emailDigestAfterDailyRun), so there's never an email on a day with no run.
 * Per user:
 *   1. "new_leads": new priority-1 leads since the last one (count + top 3).
 *   2. "no_run": a warning when the user has a search switched on but no
 *      run arrived in the last ~26 hours (once a day).
 *   3. "follow_up_due": sent outreach that is due a follow-up (once per due date).
 *   4. (Only after a daily run) one email with every notification not yet
 *      emailed or read, only if there is any (quiet day = no email), then
 *      marks them emailed.
 */
import { createHash } from "node:crypto";
import type postgres from "postgres";
import { notify } from "../notify";
import type { MaintenanceStep } from "./types";

export type DigestItem = { kind: string; title: string; body: string | null; link: string | null; createdAt: Date };
export type DigestEmail = { to: string; subject: string; html: string; text: string; idempotencyKey: string };
/** Sends one email. Injectable so tests never send real email. */
export type EmailSender = (email: DigestEmail) => Promise<{ ok: true } | { ok: false; error: string }>;

const DEFAULT_APP_URL = "https://job-hunt-copilot-theta.vercel.app";
const DEFAULT_TZ = "America/Toronto";
/** A run newer than this counts as "today's run". */
const RUN_WINDOW_HOURS = 26;
/** Unsent notifications older than this are left out of the email. */
const EMAIL_LOOKBACK_DAYS = 7;

export function appUrl(env: Record<string, string | undefined> = process.env): string {
  return (env.NEXT_PUBLIC_APP_URL || DEFAULT_APP_URL).replace(/\/+$/, "");
}

/** Sends through Resend's HTTP API. Null when RESEND_API_KEY or DIGEST_FROM isn't set. */
export function resendSender(env: Record<string, string | undefined> = process.env): EmailSender | null {
  const key = env.RESEND_API_KEY;
  const from = env.DIGEST_FROM;
  if (!key || !from) return null;
  return async (email) => {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "Idempotency-Key": email.idempotencyKey,
        },
        body: JSON.stringify({ from, to: [email.to], subject: email.subject, html: email.html, text: email.text }),
      });
      if (!res.ok) return { ok: false, error: `Resend ${res.status}: ${(await res.text()).slice(0, 200)}` };
      return { ok: true };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  };
}

/** YYYY-MM-DD in the given time zone. */
export function localDate(now: Date, timeZone = DEFAULT_TZ): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const absolute = (link: string | null, base: string) => (!link ? null : /^https?:\/\//.test(link) ? link : `${base}${link.startsWith("/") ? "" : "/"}${link}`);

/** Builds the digest email (plain, short HTML + text). Pure, for tests. */
export function renderDigest(items: DigestItem[], opts: { to: string; date: string; appUrl: string; key: string }): DigestEmail {
  const n = items.length;
  const one = items[0]!.title.replace(/\s+/g, " ").trim().slice(0, 120);
  const subject = n === 1 ? `Job Hunt: ${one}` : `Job Hunt: ${n} updates for ${opts.date}`;
  const textParts = items.map((i) => {
    const link = absolute(i.link, opts.appUrl);
    return [`- ${i.title}`, i.body ? i.body.split("\n").map((l) => `  ${l}`).join("\n") : null, link ? `  ${link}` : null]
      .filter(Boolean)
      .join("\n");
  });
  const text = `Your daily run just finished. Here's what changed in your job hunt.\n\n${textParts.join("\n\n")}\n\nOpen the app: ${opts.appUrl}/today\n\nYou get this email right after your AI's daily run, only when something changed. Turn it off on the Today page.\n`;
  const htmlItems = items
    .map((i) => {
      const link = absolute(i.link, opts.appUrl);
      const title = link ? `<a href="${escapeHtml(link)}" style="color:#111">${escapeHtml(i.title)}</a>` : escapeHtml(i.title);
      const body = i.body ? `<div style="color:#555;margin-top:4px">${escapeHtml(i.body).replace(/\n/g, "<br>")}</div>` : "";
      return `<li style="margin:0 0 14px"><strong>${title}</strong>${body}</li>`;
    })
    .join("");
  const html = `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.5;color:#111;max-width:560px">
<p>Your daily run just finished. Here's what changed in your job hunt.</p>
<ul style="padding-left:18px">${htmlItems}</ul>
<p><a href="${escapeHtml(opts.appUrl)}/today">Open the app</a></p>
<p style="color:#888;font-size:12px">You get this email right after your AI's daily run, only when something changed. Turn it off on the Today page.</p>
</div>`;
  return { to: opts.to, subject, html, text, idempotencyKey: opts.key };
}

type Prefs = { digestEmail?: boolean; timeZone?: string };

export type DigestOptions = {
  /** false = build notifications but never email (the "Run now" button). Default true. */
  sendEmail?: boolean;
  /** Email sender; default Resend from env (null = not configured, skip and log). */
  sender?: EmailSender | null;
  env?: Record<string, string | undefined>;
};

/** The digest step with options (tests inject a fake sender; "Run now" turns email off). */
export function makeBuildDigests(options: DigestOptions = {}): MaintenanceStep {
  return async (sql, { now, log, userId }) => {
    const env = options.env ?? process.env;
    const base = appUrl(env);
    const sendEmail = options.sendEmail ?? true;
    const sender = options.sender === undefined ? resendSender(env) : options.sender;
    const counts = { users: 0, newLeadNotices: 0, noRunWarnings: 0, followUpNotices: 0, emailsSent: 0, emailsSkipped: 0, emailsFailed: 0 };

    const users = userId
      ? await sql`
          select u.id, u.email, coalesce(p.notification_prefs, '{}'::jsonb) as prefs
          from auth.users u left join public.profiles p on p.user_id = u.id
          where u.id = ${userId}`
      : await sql`
          select u.id, u.email, coalesce(p.notification_prefs, '{}'::jsonb) as prefs
          from auth.users u
          join public.allow_list a on a.email = lower(u.email)
          left join public.profiles p on p.user_id = u.id`;

    let warnedNoSender = false;
    for (const u of users) {
      counts.users++;
      const uid = u.id as string;
      const prefs = (u.prefs ?? {}) as Prefs;
      const today = localDate(now, prefs.timeZone || DEFAULT_TZ);
      const added = (r: postgres.RowList<postgres.Row[]>) => r.count > 0;

      // 1. New priority-1 leads since the last "new leads" notice (or the last ~day).
      const [last] = await sql`
        select max(created_at) as at from public.notifications where user_id = ${uid} and kind = 'new_leads'`;
      const since: Date = (last?.at as Date | null) ?? new Date(now.getTime() - RUN_WINDOW_HOURS * 3600_000);
      const leads = await sql`
        select company_name, role_title, location, coalesce(apply_url, source_url) as url, why
        from public.leads
        where user_id = ${uid} and priority_band = 1 and status = 'not_applied' and source <> 'import'
          and created_at > ${since} and created_at <= ${now}
        order by score desc nulls last, created_at desc`;
      if (leads.length) {
        const top = leads.slice(0, 3).map((l) => {
          const where = l.location ? ` (${l.location})` : "";
          return [`${l.company_name}: ${l.role_title}${where}`, l.why ? `  Why: ${l.why}` : null, l.url ? `  ${l.url}` : null]
            .filter(Boolean)
            .join("\n");
        });
        const more = leads.length > 3 ? `\n…and ${leads.length - 3} more.` : "";
        const r = await insertNotice(sql, {
          userId: uid,
          kind: "new_leads",
          title: `${leads.length} new top-priority lead${leads.length === 1 ? "" : "s"}`,
          body: top.join("\n") + more,
          link: "/leads",
          dedupeKey: `new_leads:${today}`,
        });
        if (added(r)) counts.newLeadNotices++;
      }

      // 2. No run in the last ~day, while a daily search is switched on.
      const [state] = await sql`
        select
          exists (select 1 from public.search_configs where user_id = ${uid} and enabled) as has_search,
          (select max(coalesce(last_activity_at, finished_at, started_at, created_at)) from public.runs
            where user_id = ${uid} and type in ('job_search', 'tracking', 'daily')) as last_run`;
      const lastRun = state?.last_run as Date | null;
      if (state?.has_search && (!lastRun || now.getTime() - lastRun.getTime() > RUN_WINDOW_HOURS * 3600_000)) {
        const r = await insertNotice(sql, {
          userId: uid,
          kind: "no_run",
          title: "No run arrived from your AI in the last day",
          body: lastRun
            ? `The last run arrived ${lastRun.toISOString().slice(0, 16).replace("T", " ")} UTC. Check that your AI's scheduled task is on and connected.`
            : "No run has arrived yet. Set up the Daily run prompt as a scheduled task in your AI (Settings → Connect your AI).",
          link: "/runs",
          dedupeKey: `no_run:${today}`,
        });
        if (added(r)) counts.noRunWarnings++;
      }

      // 3. Sent outreach that is due a follow-up.
      const due = await sql`
        select o.id, o.follow_up_due, o.role_title, c.name as contact_name, coalesce(c.company_name, '') as company
        from public.outreach o join public.contacts c on c.id = o.contact_id and c.user_id = o.user_id
        where o.user_id = ${uid} and o.status = 'sent' and o.follow_up_due is not null and o.follow_up_due <= ${today}::date`;
      for (const o of due) {
        const at = o.company ? ` at ${o.company}` : "";
        const r = await insertNotice(sql, {
          userId: uid,
          kind: "follow_up_due",
          title: `Follow up with ${o.contact_name}${at}`,
          body: `${o.role_title ? `About ${o.role_title}. ` : ""}Follow-up was due ${dateOnly(o.follow_up_due)}. Draft a short follow-up; you send it yourself.`,
          link: "/outreach",
          dedupeKey: `follow_up_due:${o.id}:${dateOnly(o.follow_up_due)}`,
        });
        if (added(r)) counts.followUpNotices++;
      }

      // 4. One email with everything not yet emailed or read; nothing = no email.
      // "No run" warnings stay in the app: the email only goes out after a run.
      if (!sendEmail || prefs.digestEmail === false || !u.email) continue;
      const pending = await sql`
        select id, kind, title, body, link, created_at from public.notifications
        where user_id = ${uid} and emailed_at is null and read_at is null and kind <> 'no_run'
          and created_at > ${new Date(now.getTime() - EMAIL_LOOKBACK_DAYS * 86400_000)}
        order by created_at desc limit 50`;
      if (!pending.length) continue;
      if (!sender) {
        if (!warnedNoSender) log("digest: RESEND_API_KEY or DIGEST_FROM not set, so no emails were sent.");
        warnedNoSender = true;
        counts.emailsSkipped++;
        continue;
      }
      const ids = pending.map((p) => p.id as string);
      const key = `digest-${createHash("sha256").update(`${uid}:${ids.join(",")}`).digest("hex").slice(0, 32)}`;
      const email = renderDigest(
        pending.map((p) => ({ kind: p.kind, title: p.title, body: p.body, link: p.link, createdAt: p.created_at })),
        { to: u.email as string, date: today, appUrl: base, key },
      );
      const res = await sender(email);
      if (!res.ok) {
        log(`digest: email for user ${uid} failed: ${res.error}`);
        counts.emailsFailed++;
        continue;
      }
      await sql`update public.notifications set emailed_at = ${now} where user_id = ${uid} and id = any(${ids}::uuid[])`;
      counts.emailsSent++;
    }
    return counts;
  };
}

/** notify(), returning whether a row was added (dedupe keys stop repeats). */
async function insertNotice(sql: postgres.Sql, n: Parameters<typeof notify>[1]) {
  return sql`
    insert into public.notifications (user_id, kind, title, body, link, dedupe_key)
    values (${n.userId}, ${n.kind}, ${n.title.slice(0, 200)}, ${n.body?.slice(0, 2000) ?? null}, ${n.link ?? null}, ${n.dedupeKey ?? null})
    on conflict (user_id, dedupe_key) do nothing returning id`;
}

const dateOnly = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));

/** Tests swap in a fake sender here; undefined = Resend from env. */
let senderOverride: EmailSender | null | undefined;
export function setDigestSender(sender: EmailSender | null | undefined) {
  senderOverride = sender;
}

/** Right after the user's daily run finishes: notifications, then the email if anything is new. */
export function emailDigestAfterDailyRun(sql: postgres.Sql, userId: string, now = new Date()) {
  return makeBuildDigests({ sendEmail: true, sender: senderOverride })(sql, { now, log: (m) => console.log(`[digest] ${m}`), userId });
}

const defaultStep: MaintenanceStep = (sql, opts) => makeBuildDigests({ sendEmail: false })(sql, opts);

/**
 * The morning cron step: builds notifications (new leads, no-run warning,
 * follow-ups) for every user, without emailing. The email goes out after the
 * user's next daily run. `buildDigests.withOptions(...)` gives other variants.
 */
export const buildDigests: MaintenanceStep & { withOptions: typeof makeBuildDigests } = Object.assign(defaultStep, {
  withOptions: makeBuildDigests,
});
