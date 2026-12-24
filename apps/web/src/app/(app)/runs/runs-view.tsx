"use client";
/** The Runs list itself (M11 split it from the live subscription, so the demo can reuse it). */
import { useState, useTransition } from "react";
import type { RunError, RunStatus, RunStep } from "@jhc/shared";
import { useActions, useAppHref, useIsDemo } from "@/components/app-env";
import { LocalTime } from "@/components/local-time";
import { PageHeader } from "@/components/page-header";
import Link from "next/link";
import { Button } from "@/components/ui/button";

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
  channel: string | null;
  counts: Record<string, number> | null;
  last_activity_at: string | null;
};

const TYPE_LABEL: Record<string, string> = {
  daily: "Daily run",
  job_search: "Job search",
  tracking: "Application tracking",
  outreach: "Outreach",
  fetch: "Job sources (the app)",
  manual: "Manual run",
  test: "Test run",
};
const CHANNEL_LABEL: Record<string, string> = {
  connector: "via connector",
  link: "via import link",
  upload: "via file upload",
  app: "by the app",
};

/** "leadsAdded" → "leads added". */
const countLabel = (k: string) => k.replace(/([A-Z])/g, " $1").toLowerCase();

const STATUS_STYLE: Record<RunStatus, string> = {
  queued: "border-transparent bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300",
  running: "border-transparent bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  succeeded: "border-transparent bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
  failed: "border-transparent bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  cancelled: "border-transparent bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400",
};
const STEP_ICON: Record<RunStep["status"], string> = { pending: "○", running: "◐", done: "●", failed: "✕" };

export function RunsView({ runs, live }: { runs: RunRow[]; live: boolean }) {
  const { startTestRun } = useActions();
  const href = useAppHref();
  const demo = useIsDemo();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Runs"
        subtitle={
          <>
            Every run your AI sent (connector, import link or file) and the app&apos;s own daily jobs.{" "}
            {!demo && (
              <Link href={href("/runs/shadow")} className="underline-offset-4 hover:underline">
                Shadow mode →
              </Link>
            )}
          </>
        }
      >
        <span className="text-xs text-muted-foreground" data-testid="live-status">
          {live ? "● Live" : "○ Connecting…"}
        </span>
        <Button
          size="sm"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setError(undefined);
              const res = await startTestRun();
              if (res.error) setError(res.error);
            })
          }
        >
          {pending ? "Starting…" : "Test run"}
        </Button>
      </PageHeader>
      {error && <p className="mt-3 text-xs text-destructive">{error}</p>}

      {runs.length === 0 ? (
        <p className="text-muted-foreground">No runs yet. They appear here when your AI runs a prompt from Settings → Connect your AI.</p>
      ) : (
        <ul className="space-y-3" data-testid="runs-list">
          {runs.map((run) => (
            <li key={run.id} className="rounded-md border border-border p-3">
              <div className="flex items-center justify-between">
                <span>
                  <span className="font-medium">{TYPE_LABEL[run.type] ?? run.type}</span>
                  {run.channel && (
                    <span className="ml-2 text-xs text-muted-foreground" data-testid="run-channel">
                      {CHANNEL_LABEL[run.channel] ?? run.channel}
                    </span>
                  )}
                </span>
                <span className={`rounded border px-2 py-0.5 text-xs ${STATUS_STYLE[run.status]}`} data-testid="run-status">
                  {run.status}
                </span>
              </div>
              <div className="mt-1 text-xs text-muted-foreground" data-testid="run-time">
                <LocalTime iso={run.created_at} />
              </div>
              {run.counts && Object.keys(run.counts).length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground" data-testid="run-counts">
                  {Object.entries(run.counts)
                    .map(([k, v]) => `${v} ${countLabel(k)}`)
                    .join(" · ")}
                </p>
              )}
              {run.steps.length > 0 && (
                <ol className="mt-2 space-y-0.5">
                  {run.steps.map((s) => (
                    <li key={s.name} className={s.status === "pending" ? "text-muted-foreground" : ""}>
                      {STEP_ICON[s.status]} {s.name}
                    </li>
                  ))}
                </ol>
              )}
              {run.summary && <p className="mt-2">{run.summary}</p>}
              {run.errors.length > 0 && (
                <p className="mt-1 text-destructive">{run.errors.map((e) => e.message).join("; ")}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
