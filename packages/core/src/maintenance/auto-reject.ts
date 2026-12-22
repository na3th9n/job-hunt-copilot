import { notify } from "../notify";
import type { MaintenanceStep } from "./types";

/** Days without a reply after which an application is assumed rejected (spec §3.1 step 4). */
export const AUTO_REJECT_DAYS = 30;

/**
 * The 30-day no-response rule (spec §3.1 step 4). An application becomes
 * "rejected" when all of these hold:
 * - its status is exactly "applied";
 * - it was applied more than 30 days ago (date_applied, else created_at);
 * - nothing has come from the company since applying, other than the
 *   confirmation: no other application event, and no Inbox email linked to it;
 * - the user has no active outreach with that company (an outreach thread
 *   whose status is "replied"; the outreach statuses have no separate
 *   "call booked" or "referred", and a referral moves the application itself
 *   to "referred", which this rule never touches).
 *
 * Runs as the server, so every query filters by user_id itself.
 */
export const applyAutoReject: MaintenanceStep = async (sql, { now, log, userId }) => {
  // Whole days: applied on the cutoff day (exactly 30 days ago) is not yet "more than 30 days".
  const cutoffDay = new Date(now.getTime() - AUTO_REJECT_DAYS * 86_400_000).toISOString().slice(0, 10);
  const day = now.toISOString().slice(0, 10);
  const note = `Assumed rejected: no response in ${AUTO_REJECT_DAYS}+ days (auto, ${day})`;

  const rows = await sql`
    select a.id, a.user_id, a.company_name, a.position
    from public.applications a
    where a.status = 'applied'
      and (${userId ?? null}::uuid is null or a.user_id = ${userId ?? null}::uuid)
      and coalesce(a.date_applied, (a.created_at at time zone 'UTC')::date) < ${cutoffDay}::date
      and not exists (
        select 1 from public.application_events e
        where e.user_id = a.user_id and e.application_id = a.id and e.type <> 'confirmation'
          and e.occurred_at >= coalesce(a.date_applied::timestamptz, a.created_at))
      and not exists (
        select 1 from public.inbox_items i
        where i.user_id = a.user_id and i.application_id = a.id
          and i.received_at >= coalesce(a.date_applied::timestamptz, a.created_at))
      and not exists (
        select 1 from public.outreach o
        left join public.contacts c on c.id = o.contact_id and c.user_id = o.user_id
        left join public.leads l on l.id = o.lead_id and l.user_id = o.user_id
        left join public.applications oa on oa.id = o.application_id and oa.user_id = o.user_id
        where o.user_id = a.user_id and o.status = 'replied'
          and (o.application_id = a.id
            or lower(btrim(coalesce(c.company_name, ''))) = lower(btrim(a.company_name))
            or lower(btrim(coalesce(l.company_name, ''))) = lower(btrim(a.company_name))
            or lower(btrim(coalesce(oa.company_name, ''))) = lower(btrim(a.company_name))))`;

  let rejected = 0;
  for (const r of rows) {
    await sql.begin(async (tx) => {
      const res = await tx`
        update public.applications
        set status = 'rejected',
            notes = case when coalesce(notes, '') = '' then ${note} else notes || E'\n' || ${note} end,
            last_activity_at = ${now}
        where id = ${r.id} and user_id = ${r.user_id} and status = 'applied'
        returning id`;
      if (!res.length) return;
      await tx`
        insert into public.application_events (user_id, application_id, type, occurred_at, summary)
        values (${r.user_id}, ${r.id}, 'auto_rejected', ${now}, ${note})`;
      await notify(tx, {
        userId: r.user_id as string,
        kind: "auto_rejected",
        title: `Assumed rejected: ${r.company_name} · ${r.position}`,
        body: note,
        link: "/applications",
        dedupeKey: `auto_rejected:${r.id}`,
      });
      rejected++;
    });
  }
  if (rejected) log(`auto-reject: ${rejected} application(s) marked rejected`);
  return { autoRejected: rejected };
};
