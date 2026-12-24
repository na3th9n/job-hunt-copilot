"use client";
/** "Draft outreach" and "Copy prompt" for one lead (M8). Shown in the lead side panel. */
import { useActions, useAppHref } from "@/components/app-env";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import type { QueueState } from "./outreach-actions";

const STATE_LABEL: Record<NonNullable<QueueState>["status"], string> = {
  open: "Queued: your AI picks it up on its next Outreach run",
  claimed: "In progress: your AI is working on it",
  done: "Done",
  failed: "Failed",
  cancelled: "Cancelled",
};

export function OutreachButtons({ leadId, company, role }: { leadId: string; company: string; role: string }) {
  const { getOutreachState, leadOutreachPrompt, queueOutreach } = useActions();
  const href = useAppHref();
  const hydrated = useHydrated();
  // Keyed by lead, so switching leads in the panel never shows the previous lead's state.
  const [loaded, setLoaded] = useState<{ leadId: string; state: QueueState; drafts: number } | null>(null);
  const [note, setNote] = useState<{ leadId: string; text: string } | null>(null);
  const [pending, start] = useTransition();
  const state = loaded?.leadId === leadId ? loaded.state : null;
  const drafts = loaded?.leadId === leadId ? loaded.drafts : 0;
  const msg = note?.leadId === leadId ? note.text : null;
  const setMsg = (text: string) => setNote({ leadId, text });

  useEffect(() => {
    let live = true;
    getOutreachState(leadId).then((r) => {
      if (live) setLoaded({ leadId, state: r.state, drafts: r.drafts });
    });
    return () => {
      live = false;
    };
  }, [leadId, getOutreachState]);

  const inQueue = state?.status === "open" || state?.status === "claimed";

  function queue() {
    start(async () => {
      const r = await queueOutreach(leadId);
      if (r.error) return setMsg(r.error);
      setLoaded({ leadId, state: r.state ?? null, drafts });
      setMsg(r.already ? "Already in the outreach queue." : `Added ${company} to the outreach queue.`);
    });
  }

  function copyPrompt() {
    start(async () => {
      const r = await leadOutreachPrompt(leadId);
      if (!r.prompt) return setMsg(r.error ?? "Couldn't build the prompt.");
      try {
        await navigator.clipboard.writeText(r.prompt);
        setMsg("Prompt copied. Paste it into any AI; it drafts, you send.");
      } catch {
        setMsg("Couldn't reach the clipboard. Try again.");
      }
    });
  }

  return (
    <div className="mt-4 border-t border-border pt-3" data-testid="outreach-buttons" data-hydrated={hydrated ? "true" : undefined}>
      <div className="text-xs font-medium text-muted-foreground">Outreach</div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button size="sm" variant="outline" onClick={queue} disabled={!hydrated || pending || inQueue} data-testid="draft-outreach" title={`Queue ${role} at ${company} for your AI`}>
          {inQueue ? "Queued" : "Draft outreach"}
        </Button>
        <Button size="sm" variant="outline" onClick={copyPrompt} disabled={!hydrated || pending} data-testid="copy-outreach-prompt" title="Copy a prompt for just this lead, for any AI">
          Copy prompt
        </Button>
      </div>
      {state && (
        <p className="mt-2 text-xs text-muted-foreground" data-testid="outreach-queue-state" data-status={state.status}>
          {STATE_LABEL[state.status]}
          {state.note ? `: ${state.note}` : ""}
        </p>
      )}
      {drafts > 0 && (
        <Link href={href("/outreach")} className="mt-1 block text-xs text-highlight underline-offset-4 hover:underline" data-testid="outreach-drafts-link">
          {drafts} draft{drafts === 1 ? "" : "s"} on the Outreach page →
        </Link>
      )}
      {msg && (
        <p className="mt-2 text-xs" role="status" data-testid="outreach-msg">
          {msg}
        </p>
      )}
    </div>
  );
}
