"use client";
import { useActions } from "@/components/app-env";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import { Section, inputCls } from "../fields";
import { CONFIRM_PHRASE } from "./phrase";

export function DataView({ email, exportHref = "/api/export" }: { email: string; exportHref?: string }) {
  const { deleteMyData } = useActions();
  const hydrated = useHydrated();
  const [confirmText, setConfirmText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ready = confirmText.trim().toLowerCase() === CONFIRM_PHRASE;

  return (
    <div className="max-w-2xl space-y-5" data-testid="your-data" data-hydrated={hydrated ? "" : undefined}>
      <Section title="Export">
        <p className="text-sm text-muted-foreground">
          Download everything the app stores for you as one JSON file: profile, searches and their history, leads, filtered-out log, applications and their events,
          inbox summaries, contacts, outreach drafts, queue, notifications, runs and company notes. Import keys are listed by name only (their secret is never stored).
        </p>
        <Button asChild variant="outline" size="sm">
          <a href={exportHref} download={exportHref.startsWith("data:") ? "demo-data.json" : true} data-testid="export-link">
            Download my data (JSON)
          </a>
        </Button>
      </Section>

      <Section title="Delete everything">
        <p className="text-sm text-muted-foreground">
          This deletes your account ({email}) and all of your data from the app straight away, including your import keys, so your AI can no longer connect. It can&apos;t be undone:
          export first if you want a copy. Drafts you already sent from your own email or LinkedIn aren&apos;t affected.
        </p>
        <p className="text-sm text-muted-foreground">
          Your email stays on the invite list, so you could sign in again later and start fresh. Ask the admin if you want it removed too.
        </p>
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ready) return;
            setError(null);
            start(async () => {
              const res = await deleteMyData(confirmText);
              if (res?.error) setError(res.error);
            });
          }}
        >
          <label className="block space-y-1">
            <span className="text-sm font-medium">Type “{CONFIRM_PHRASE}” to confirm</span>
            <input className={inputCls} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" data-testid="delete-confirm" />
          </label>
          <Button type="submit" variant="destructive" size="sm" disabled={!ready || pending}>
            {pending ? "Deleting…" : "Delete my account and data"}
          </Button>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </form>
      </Section>
    </div>
  );
}
