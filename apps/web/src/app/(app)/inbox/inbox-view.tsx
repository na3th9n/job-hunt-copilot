"use client";
import { useActions, useAppHref, useIsDemo } from "@/components/app-env";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LocalTime } from "@/components/local-time";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import { useServerState } from "@/lib/use-server-state";

export type InboxRow = {
  id: string;
  gmail_message_id: string;
  received_at: string;
  from_label: string | null;
  company_name: string | null;
  summary: string;
  application_id: string | null;
  done_at: string | null;
  application: { id: string; company_name: string; position: string; status: string } | null;
};
export type AliasRow = { id: string; alias: string; company_name: string };

const inputCls =
  "w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30";

/** Opens the message in the user's own Gmail (first signed-in account). The app never has the email itself. */
const gmailUrl = (id: string) => `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(id)}`;

export function InboxView({ items: initial, aliases }: { items: InboxRow[]; aliases: AliasRow[] }) {
  const { setInboxDone } = useActions();
  const hydrated = useHydrated();
  const [items, setItems] = useServerState(initial);
  const [undo, setUndo] = useState<InboxRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const [showDone, setShowDone] = useState(false);

  const open = items.filter((i) => !i.done_at);
  const done = items.filter((i) => i.done_at);

  function mark(item: InboxRow, isDone: boolean) {
    setError(null);
    const doneAt = isDone ? new Date().toISOString() : null;
    setItems((all) => all.map((i) => (i.id === item.id ? { ...i, done_at: doneAt } : i)));
    setUndo(isDone ? item : null);
    start(async () => {
      const res = await setInboxDone(item.id, isDone);
      if (res.error) {
        setError(res.error);
        setItems((all) => all.map((i) => (i.id === item.id ? { ...i, done_at: item.done_at } : i)));
      }
    });
  }

  return (
    <div className="space-y-8" data-testid="inbox" data-hydrated={hydrated ? "" : undefined}>
      <div>
        <PageHeader
          title="Inbox"
          subtitle="Emails from real people waiting on your reply, found by your AI's tracking run. The app keeps only a one-line summary; open the email in Gmail to read and answer it."
        />

        {undo && (
          <div className="mb-3 flex items-center gap-3 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm" role="status" data-testid="undo-bar">
            <span>
              Marked done: {undo.from_label ?? undo.company_name ?? "email"}.
            </span>
            <Button variant="outline" size="xs" onClick={() => mark(undo, false)} data-testid="undo">
              Undo
            </Button>
          </div>
        )}
        {error && (
          <p role="alert" className="mb-3 text-sm text-destructive">
            {error}
          </p>
        )}

        <h2 className="mb-2 text-base font-semibold">
          Needs reply <span className="text-muted-foreground">({open.length})</span>
        </h2>
        {open.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground" data-testid="inbox-empty">
            Nothing needs a reply. When your AI&apos;s tracking run finds an email from a recruiter, referrer or hiring manager waiting on you, it shows up here.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border" data-testid="inbox-list">
            {open.map((i) => (
              <InboxItem key={i.id} item={i} onDone={() => mark(i, true)} />
            ))}
          </ul>
        )}

        {done.length > 0 && (
          <div className="mt-4">
            <button className="text-sm text-muted-foreground hover:text-foreground" onClick={() => setShowDone((s) => !s)} data-testid="toggle-done">
              {showDone ? "Hide" : "Show"} done in the last 30 days ({done.length})
            </button>
            {showDone && (
              <ul className="mt-2 divide-y divide-border rounded-md border border-border text-muted-foreground" data-testid="inbox-done-list">
                {done.map((i) => (
                  <InboxItem key={i.id} item={i} onUndo={() => mark(i, false)} />
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <Aliases aliases={aliases} />
    </div>
  );
}

function InboxItem({ item, onDone, onUndo }: { item: InboxRow; onDone?: () => void; onUndo?: () => void }) {
  const href = useAppHref();
  const demo = useIsDemo();
  const who = item.from_label ?? "Someone";
  return (
    <li className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:justify-between" data-testid="inbox-item">
      <div className="min-w-0 space-y-1">
        <div className="text-sm">
          <span className="font-medium">{who}</span>
          {item.company_name && <span className="text-muted-foreground"> · {item.company_name}</span>}
          <span className="text-xs text-muted-foreground">
            {" "}
            · <LocalTime iso={item.received_at} />
          </span>
        </div>
        <p className="text-sm" data-testid="inbox-summary">
          {item.summary}
        </p>
        {item.application && (
          <p className="text-xs text-muted-foreground" data-testid="inbox-application">
            About:{" "}
            <Link href={href("/applications")} className="underline underline-offset-2 hover:text-foreground">
              {item.application.company_name} · {item.application.position}
            </Link>
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {demo ? (
          <span className="text-sm text-muted-foreground" data-testid="open-gmail-off">
            Open in Gmail (off in the demo)
          </span>
        ) : (
          <a
            href={gmailUrl(item.gmail_message_id)}
            target="_blank"
            rel="noreferrer"
            className="text-sm underline underline-offset-2 hover:text-foreground"
            data-testid="open-gmail"
          >
            Open in Gmail
          </a>
        )}
        {onDone && (
          <Button size="sm" variant="outline" onClick={onDone} data-testid="mark-done">
            Mark done
          </Button>
        )}
        {onUndo && (
          <Button size="sm" variant="ghost" onClick={onUndo} data-testid="mark-not-done">
            Not done
          </Button>
        )}
      </div>
    </li>
  );
}

function Aliases({ aliases }: { aliases: AliasRow[] }) {
  const { deleteAlias, saveAlias } = useActions();
  const router = useRouter();
  const [alias, setAlias] = useState("");
  const [company, setCompany] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function add() {
    setError(null);
    start(async () => {
      const res = await saveAlias({ alias, company });
      if (res.error) return setError(res.error);
      setAlias("");
      setCompany("");
      router.refresh();
    });
  }
  function remove(a: AliasRow) {
    setError(null);
    start(async () => {
      const res = await deleteAlias(a.id);
      if (res.error) setError(res.error);
      router.refresh();
    });
  }

  return (
    <section className="space-y-4 rounded-md border border-border p-4" data-testid="aliases">
      <div>
        <h2 className="text-base font-semibold">Company aliases</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          When a company emails under another name, add it here so its emails match your applications. For example, Amazon roles often email from Twitch or AWS.
        </p>
      </div>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <label className="block min-w-40 flex-1 space-y-1">
          <span className="text-sm font-medium">Emails come from</span>
          <input data-testid="alias-input" className={inputCls} value={alias} onChange={(e) => setAlias(e.target.value)} maxLength={120} placeholder="Twitch" />
        </label>
        <label className="block min-w-40 flex-1 space-y-1">
          <span className="text-sm font-medium">Company in your applications</span>
          <input data-testid="alias-company" className={inputCls} value={company} onChange={(e) => setCompany(e.target.value)} maxLength={200} placeholder="Amazon" />
        </label>
        <Button type="submit" disabled={pending || !alias.trim() || !company.trim()} data-testid="alias-add">
          Add alias
        </Button>
      </form>
      {error && (
        <p role="alert" data-testid="alias-error" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {aliases.length === 0 ? (
        <p className="text-sm text-muted-foreground">No aliases yet.</p>
      ) : (
        <ul className="divide-y divide-border text-sm" data-testid="alias-list">
          {aliases.map((a) => (
            <li key={a.id} className="flex items-center justify-between py-1.5" data-testid="alias-row">
              <span>
                {a.alias} <span className="text-muted-foreground">→</span> {a.company_name}
              </span>
              <Button variant="ghost" size="xs" onClick={() => remove(a)} disabled={pending} aria-label={`Remove alias ${a.alias}`}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
