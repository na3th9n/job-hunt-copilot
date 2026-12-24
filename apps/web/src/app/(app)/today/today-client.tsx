"use client";
import { useActions, useAppHref } from "@/components/app-env";
import Link from "next/link";
import { useState, useTransition } from "react";
import { LocalTime } from "@/components/local-time";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import { useServerState } from "@/lib/use-server-state";

export type NotificationRow = { id: string; kind: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string };

const KIND_LABEL: Record<string, string> = {
  new_application: "New application",
  status_change: "Status change",
  auto_rejected: "Auto-rejected",
  needs_reply: "Needs a reply",
  new_leads: "New leads",
  no_run: "No run",
  follow_up_due: "Follow-up due",
  queue_done: "Queue done",
};

export function Notifications({ initial }: { initial: NotificationRow[] }) {
  const { markAllRead, markRead } = useActions();
  const href = useAppHref();
  const hydrated = useHydrated();
  const [rows, setRows] = useServerState(initial);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const unread = rows.filter((r) => !r.read_at).length;

  const readOne = (id: string) =>
    start(async () => {
      setError(undefined);
      setRows((rs) => rs.map((r) => (r.id === id ? { ...r, read_at: new Date().toISOString() } : r)));
      const res = await markRead(id);
      if (res.error) setError(res.error);
    });
  const readAll = () =>
    start(async () => {
      setError(undefined);
      const at = new Date().toISOString();
      setRows((rs) => rs.map((r) => ({ ...r, read_at: r.read_at ?? at })));
      const res = await markAllRead();
      if (res.error) setError(res.error);
    });

  return (
    <section data-testid="notifications" data-hydrated={hydrated || undefined}>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold">
          Notifications{unread ? <span className="ml-1 text-muted-foreground" data-testid="unread-count">({unread} unread)</span> : null}
        </h2>
        {unread > 0 && (
          <Button size="xs" variant="outline" disabled={pending} onClick={readAll}>
            Mark all read
          </Button>
        )}
      </div>
      {error && <p className="mb-2 text-xs text-destructive">{error}</p>}
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="no-notifications">
          Nothing yet. New applications, status changes, top leads and reminders show up here.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border">
          {rows.map((n) => (
            <li key={n.id} data-testid="notification" data-read={n.read_at ? "true" : "false"} className={`p-3 text-sm ${n.read_at ? "text-muted-foreground" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs text-muted-foreground">
                    {KIND_LABEL[n.kind] ?? n.kind} · <LocalTime iso={n.created_at} />
                  </div>
                  <div className={n.read_at ? "" : "font-medium"}>
                    {n.link ? (
                      <Link href={href(n.link)} className="hover:underline" onClick={() => !n.read_at && readOne(n.id)}>
                        {n.title}
                      </Link>
                    ) : (
                      n.title
                    )}
                  </div>
                  {n.body && <p className="mt-1 whitespace-pre-line break-words text-muted-foreground">{n.body}</p>}
                </div>
                {!n.read_at && (
                  <Button size="xs" variant="ghost" disabled={pending} onClick={() => readOne(n.id)}>
                    Mark read
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function RunDailyButton() {
  const { runDailyNow } = useActions();
  const hydrated = useHydrated();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex items-center gap-2" data-testid="run-daily" data-hydrated={hydrated || undefined}>
      {msg && (
        <span role="status" className={`text-xs ${msg.ok ? "text-muted-foreground" : "text-destructive"}`}>
          {msg.text}
        </span>
      )}
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        title="Runs the app's own daily jobs for you now (no email). Your AI's run is separate."
        onClick={() =>
          start(async () => {
            setMsg(null);
            const res = await runDailyNow();
            setMsg(res.error ? { ok: false, text: res.error } : { ok: true, text: res.summary ?? "Done." });
          })
        }
      >
        {pending ? "Running…" : "Run my daily jobs now"}
      </Button>
    </div>
  );
}

export function DigestToggle({ initial }: { initial: boolean }) {
  const { setDigestEmail } = useActions();
  const hydrated = useHydrated();
  const [on, setOn] = useServerState(initial);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <section className="rounded-md border border-border p-3 text-sm" data-testid="digest-toggle" data-hydrated={hydrated || undefined}>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={on}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.checked;
            setOn(next);
            start(async () => {
              setError(undefined);
              const res = await setDigestEmail(next);
              if (res.error) {
                setOn(!next);
                setError(res.error);
              }
            });
          }}
        />
        <span className="font-medium">Daily summary email</span>
      </label>
      <p className="mt-1 text-muted-foreground">
        One short email right after your AI&apos;s daily run finishes, only when something changed. No run that day, no email. It goes to the address you sign in with. To change the time, change when your AI&apos;s scheduled task runs.
      </p>
      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </section>
  );
}
