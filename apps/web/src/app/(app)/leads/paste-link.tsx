"use client";
/**
 * "Paste a job link" (M5), shown above the leads table. The link waits in a
 * queue; the user's own AI fills in the lead on its next run (get_queue). The
 * app never opens the link itself. Also a small "Check job sources now".
 */
import { useActions } from "@/components/app-env";
import { useCallback, useEffect, useState, useTransition } from "react";
import { LocalTime } from "@/components/local-time";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import type { JobLink } from "./paste-link-actions";

const STATUS: Record<JobLink["status"], { label: string; cls: string }> = {
  open: { label: "Waiting for your AI", cls: "bg-muted text-muted-foreground" },
  claimed: { label: "Your AI is on it", cls: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200" },
  done: { label: "Done", cls: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200" },
  failed: { label: "Couldn't read it", cls: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200" },
  cancelled: { label: "Removed", cls: "bg-muted text-muted-foreground" },
};

export function PasteLink() {
  const { addJobLink, cancelJobLink, checkSourcesNow, listJobLinks } = useActions();
  const hydrated = useHydrated();
  const [url, setUrl] = useState("");
  const [links, setLinks] = useState<JobLink[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [pending, start] = useTransition();
  const [checking, startCheck] = useTransition();

  const refresh = useCallback(() => listJobLinks().then(setLinks, () => {}), [listJobLinks]);
  useEffect(() => {
    refresh();
  }, [refresh]);

  function add() {
    setError(null);
    setNotice(null);
    start(async () => {
      const res = await addJobLink(url);
      if (res.error) return setError(res.error);
      setUrl("");
      setNotice("Queued. Your AI will fill it in on its next run.");
      await refresh();
    });
  }

  function remove(id: string) {
    setError(null);
    start(async () => {
      const res = await cancelJobLink(id);
      if (res.error) setError(res.error);
      await refresh();
    });
  }

  function check() {
    setError(null);
    setNotice(null);
    startCheck(async () => {
      const res = await checkSourcesNow();
      if (res.error) setError(res.error);
      else if (res.message) setNotice(res.message);
    });
  }

  const shown = showAll ? links : links.slice(0, 3);

  return (
    <div className="mb-4 rounded-md border border-border p-3" data-testid="paste-link" data-hydrated={hydrated ? "" : undefined}>
      <form
        noValidate
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <label htmlFor="paste-link-url" className="text-sm font-medium">
          Paste a job link
        </label>
        <input
          id="paste-link-url"
          data-testid="paste-link-url"
          type="url"
          inputMode="url"
          placeholder="https://…"
          className="min-w-64 flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          maxLength={2000}
        />
        <Button type="submit" size="sm" disabled={pending || !url.trim()}>
          Add
        </Button>
        <button
          type="button"
          className="text-xs text-muted-foreground underline-offset-4 hover:underline disabled:opacity-50"
          onClick={check}
          disabled={checking}
          data-testid="check-sources"
        >
          {checking ? "Checking job sources…" : "Check job sources now"}
        </button>
      </form>
      <p className="mt-1 text-xs text-muted-foreground">Your AI opens it on its next run and adds it as a lead. The app never applies for you.</p>

      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive" data-testid="paste-link-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-2 text-sm text-muted-foreground" data-testid="paste-link-notice">
          {notice}
        </p>
      )}

      {links.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm" data-testid="job-links">
          {shown.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2" data-testid="job-link" data-status={l.status}>
              <span className={`rounded px-1.5 py-0.5 text-xs ${STATUS[l.status].cls}`}>{STATUS[l.status].label}</span>
              {/^https?:\/\//i.test(l.url) ? (
                <a href={l.url} target="_blank" rel="noopener noreferrer" className="max-w-md truncate underline-offset-4 hover:underline">
                  {l.url}
                </a>
              ) : (
                <span className="max-w-md truncate">{l.url}</span>
              )}
              <span className="text-xs text-muted-foreground">
                <LocalTime iso={l.createdAt} />
              </span>
              {l.note && <span className="text-xs text-muted-foreground">· {l.note}</span>}
              {l.status === "open" && (
                <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={() => remove(l.id)} disabled={pending}>
                  Remove
                </button>
              )}
            </li>
          ))}
          {links.length > 3 && (
            <li>
              <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={() => setShowAll((s) => !s)}>
                {showAll ? "Show fewer" : `Show all ${links.length}`}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
