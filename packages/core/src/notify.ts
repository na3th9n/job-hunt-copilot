import type postgres from "postgres";

export type NotificationKind =
  | "new_application"
  | "status_change"
  | "auto_rejected"
  | "needs_reply"
  | "new_leads"
  | "no_run"
  | "follow_up_due"
  | "queue_done";

/**
 * Adds an in-app notification (the morning digest emails unsent ones, D5).
 * `dedupeKey` stops the same event notifying twice. Works inside a user
 * transaction (RLS) or as the server (then userId must be right).
 */
export async function notify(
  tx: postgres.TransactionSql | postgres.Sql,
  n: { userId: string; kind: NotificationKind; title: string; body?: string | null; link?: string | null; dedupeKey?: string | null },
) {
  await tx`
    insert into public.notifications (user_id, kind, title, body, link, dedupe_key)
    values (${n.userId}, ${n.kind}, ${n.title.slice(0, 200)}, ${n.body?.slice(0, 2000) ?? null}, ${n.link ?? null}, ${n.dedupeKey ?? null})
    on conflict (user_id, dedupe_key) do nothing`;
}
