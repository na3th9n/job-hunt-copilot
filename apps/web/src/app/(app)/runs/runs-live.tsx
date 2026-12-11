"use client";
import { useEffect, useState, useTransition } from "react";
import type { RunError, RunStatus, RunStep } from "@jhc/shared";
import { createClient } from "@/lib/supabase/client";
import { startTestRun } from "./actions";

export type RunRow = {
  id: string;
  type: string;
  status: RunStatus;
  steps: RunStep[];
  started_at: string | null;
  finished_at: string | null;
  summary: string | null;
  errors: RunError[];
  created_at: string;
};

const STATUS_STYLE: Record<RunStatus, string> = {
  queued: "bg-neutral-100 text-neutral-700",
  running: "bg-blue-100 text-blue-800",
  succeeded: "bg-green-100 text-green-800",
  failed: "bg-red-100 text-red-800",
  cancelled: "bg-neutral-100 text-neutral-500",
};
const STEP_ICON: Record<RunStep["status"], string> = { pending: "○", running: "◐", done: "●", failed: "✕" };

/** Runs list that updates live: Supabase Realtime pushes every change to this user's runs rows. */
export function RunsLive({ userId, initialRuns }: { userId: string; initialRuns: RunRow[] }) {
  const [runs, setRuns] = useState(initialRuns);
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();


  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let cancelled = false;

    (async () => {
      // Hand the signed-in user's token to Realtime *before* joining, so the
      // database checks RLS as this user (otherwise it may join as anonymous
      // and silently receive nothing).
      const { data } = await supabase.auth.getSession();
      await supabase.realtime.setAuth(data.session?.access_token ?? null);
      if (cancelled) return;

      // A unique channel name per mount: the browser client is shared, and reusing a
      // name after React re-mounts this component would attach to a removed channel.
      channel = supabase
        .channel(`runs:${userId}:${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "runs", filter: `user_id=eq.${userId}` },
          (payload) => {
            if (payload.eventType === "DELETE") {
              const goneId = (payload.old as { id?: string }).id;
              setRuns((prev) => prev.filter((r) => r.id !== goneId));
              return;
            }
            const row = payload.new as RunRow;
            if (!row?.id) return;
            setRuns((prev) => {
              const rest = prev.filter((r) => r.id !== row.id);
              const existing = prev.find((r) => r.id === row.id);
              const merged = { ...existing, ...row } as RunRow;
              return [merged, ...rest].sort((a, b) => b.created_at.localeCompare(a.created_at));
            });
          },
        )
        .subscribe((status) => {
          setLive(status === "SUBSCRIBED");
        });
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [userId]);

  return (
    <div className="max-w-2xl">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Runs</h1>
        <div className="flex items-center gap-3">
          <span className="text-xs text-neutral-500" data-testid="live-status">
            {live ? "● Live" : "○ Connecting…"}
          </span>
          <button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                setError(undefined);
                const res = await startTestRun();
                if (res.error) setError(res.error);
              })
            }
            className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm text-white hover:bg-neutral-700 disabled:opacity-50 dark:bg-white dark:text-neutral-900"
          >
            {pending ? "Starting…" : "Test run"}
          </button>
        </div>
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      {runs.length === 0 ? (
        <p className="mt-6 text-sm text-neutral-500">No runs yet. Press “Test run” to start one.</p>
      ) : (
        <ul className="mt-6 space-y-3" data-testid="runs-list">
          {runs.map((run) => (
            <li key={run.id} className="rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium capitalize">{run.type} run</span>
                <span className={`rounded px-2 py-0.5 text-xs ${STATUS_STYLE[run.status]}`} data-testid="run-status">
                  {run.status}
                </span>
              </div>
              <div className="mt-1 text-xs text-neutral-500" suppressHydrationWarning>
                {/* Server (UTC) and browser (local time) format this differently. */}
                {new Date(run.created_at).toLocaleString()}
              </div>
              {run.steps.length > 0 && (
                <ol className="mt-2 space-y-0.5 text-sm">
                  {run.steps.map((s) => (
                    <li key={s.name} className={s.status === "pending" ? "text-neutral-400" : ""}>
                      {STEP_ICON[s.status]} {s.name}
                    </li>
                  ))}
                </ol>
              )}
              {run.summary && <p className="mt-2 text-sm">{run.summary}</p>}
              {run.errors.length > 0 && (
                <p className="mt-1 text-sm text-red-600">{run.errors.map((e) => e.message).join("; ")}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
