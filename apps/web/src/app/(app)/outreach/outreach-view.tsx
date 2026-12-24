"use client";
/**
 * The outreach workspace (M8): what's queued for the user's AI, contacts grouped
 * by company (each with its source link, to confirm before sending), drafts
 * with Copy buttons, and status tracking. The app never sends: "Mark sent"
 * just records that the user sent it themselves.
 */
import { useActions } from "@/components/app-env";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { LocalTime } from "@/components/local-time";
import { useHydrated } from "@/lib/use-hydrated";
import {
  CHANNEL_LABEL,
  CONTACT_TYPE_LABEL,
  NOTE_LIMIT,
  OUTREACH_STATUSES,
  OUTREACH_STATUS_LABEL,
  isFollowUpDue,
  type OutreachStatus,
} from "./rules";
import { useServerDraft, useServerState } from "@/lib/use-server-state";

export type ContactRow = {
  id: string;
  company_name: string | null;
  name: string;
  title: string | null;
  contact_type: string;
  linkedin_url: string | null;
  email: string | null;
  source: string | null;
  source_url: string | null;
  notes: string | null;
  confirmed_at: string | null;
  created_at: string;
};

export type OutreachRow = {
  id: string;
  contact_id: string;
  lead_id: string | null;
  application_id: string | null;
  role_title: string | null;
  channel: string;
  connection_note: string | null;
  follow_up_message: string | null;
  email_subject: string | null;
  email_body: string | null;
  status: OutreachStatus;
  date_sent: string | null;
  follow_up_due: string | null;
  notes: string | null;
  created_at: string;
};

export type QueueRow = {
  id: string;
  kind: "outreach" | "research_company" | "job_link";
  status: "open" | "claimed" | "done" | "failed" | "cancelled";
  company: string;
  role: string | null;
  note: string | null;
  at: string;
};

const QUEUE_LABEL: Record<QueueRow["status"], string> = {
  open: "Queued",
  claimed: "In progress",
  done: "Done",
  failed: "Failed",
  cancelled: "Cancelled",
};
const QUEUE_TONE: Record<QueueRow["status"], string> = {
  open: "bg-amber-400",
  claimed: "bg-sky-400",
  done: "bg-emerald-400",
  failed: "bg-red-500",
  cancelled: "bg-neutral-500",
};

type Filter = "all" | "to_send" | "sent" | "follow_up" | "replied" | "closed" | "unconfirmed";
const FILTERS: Array<[Filter, string]> = [
  ["all", "All"],
  ["to_send", "To send"],
  ["follow_up", "Follow-up due"],
  ["sent", "Sent"],
  ["replied", "Replied"],
  ["closed", "Closed"],
  ["unconfirmed", "Needs confirming"],
];

/** Today in the viewer's time zone, YYYY-MM-DD. */
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const needsConfirm = (c: ContactRow) => c.source === "ai" && !c.confirmed_at;

const companyKey = (s: string | null) => (s ?? "").trim().toLowerCase() || "(no company)";

export function OutreachView({ contacts: initialContacts, outreach: initialOutreach, queue }: { contacts: ContactRow[]; outreach: OutreachRow[]; queue: QueueRow[] }) {
  const { outreachQueuePrompt } = useActions();
  const hydrated = useHydrated();
  const router = useRouter();
  const [contacts, setContacts] = useServerState(initialContacts);
  const [outreach, setOutreach] = useServerState(initialOutreach);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const today = hydrated ? localToday() : new Date().toISOString().slice(0, 10);

  const byContact = useMemo(() => {
    const m = new Map<string, OutreachRow[]>();
    for (const o of outreach) m.set(o.contact_id, [...(m.get(o.contact_id) ?? []), o]);
    return m;
  }, [outreach]);

  const followUps = outreach.filter((o) => isFollowUpDue(o, today)).length;
  const toConfirm = contacts.filter(needsConfirm).length;

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const matchRow = (o: OutreachRow) => {
      switch (filter) {
        case "to_send":
          return o.status === "drafted" || o.status === "ready_to_send" || o.status === "to_find";
        case "sent":
          return o.status === "sent";
        case "follow_up":
          return isFollowUpDue(o, today);
        case "replied":
          return o.status === "replied";
        case "closed":
          return o.status === "closed";
        default:
          return true;
      }
    };
    const shown = contacts.filter((c) => {
      if (needle && ![c.name, c.company_name, c.title].some((s) => (s ?? "").toLowerCase().includes(needle))) return false;
      if (filter === "all") return true;
      if (filter === "unconfirmed") return needsConfirm(c);
      return (byContact.get(c.id) ?? []).some(matchRow);
    });
    const m = new Map<string, { company: string; contacts: ContactRow[] }>();
    for (const c of shown) {
      const k = companyKey(c.company_name);
      if (!m.has(k)) m.set(k, { company: c.company_name?.trim() || "(no company)", contacts: [] });
      m.get(k)!.contacts.push(c);
    }
    return [...m.values()].sort((a, b) => a.company.localeCompare(b.company));
  }, [contacts, byContact, filter, q, today]);

  function copyFullPrompt(mode: "outreach" | "networking") {
    start(async () => {
      const r = await outreachQueuePrompt(mode);
      if (!r.prompt) return setMsg(r.error ?? "Couldn't build the prompt.");
      try {
        await navigator.clipboard.writeText(r.prompt);
        setMsg(mode === "outreach" ? "Outreach prompt copied. Paste it into your AI." : "Networking prompt copied. Paste it into your AI.");
      } catch {
        setMsg("Couldn't reach the clipboard. Try again.");
      }
    });
  }

  return (
    <div className="space-y-8" data-testid="outreach-view" data-hydrated={hydrated ? "true" : undefined}>
      <QueuePanel queue={queue} onCopyPrompt={copyFullPrompt} pending={pending} hydrated={hydrated} onChanged={() => router.refresh()} />

      <section>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-semibold">Contacts</h2>
          {followUps > 0 && (
            <span className="rounded bg-amber-400/15 px-2 py-0.5 text-xs text-amber-600 dark:text-amber-300" data-testid="followups-due-count">
              {followUps} follow-up{followUps === 1 ? "" : "s"} due
            </span>
          )}
          {toConfirm > 0 && (
            <span className="rounded bg-sky-400/15 px-2 py-0.5 text-xs text-sky-700 dark:text-sky-300" data-testid="to-confirm-count">
              {toConfirm} found by your AI to confirm
            </span>
          )}
          <div className="ml-auto flex items-center gap-2">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search people or companies"
              aria-label="Search contacts"
              className="h-8 w-56 rounded-md border border-border bg-background px-2 text-sm"
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-1" role="tablist" aria-label="Filter outreach">
          {FILTERS.map(([f, label]) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={`rounded px-2 py-1 text-xs ${filter === f ? "bg-accent font-medium" : "text-muted-foreground hover:bg-accent/60"}`}
              data-testid={`filter-${f}`}
            >
              {label}
            </button>
          ))}
        </div>
        {msg && (
          <p className="mt-2 text-sm" role="status" data-testid="outreach-page-msg">
            {msg}
          </p>
        )}

        {groups.length === 0 ? (
          <p className="mt-6 text-sm text-muted-foreground" data-testid="outreach-empty">
            {contacts.length === 0
              ? 'No contacts yet. Click "Draft outreach" on a lead, then run the Outreach prompt in your AI.'
              : "Nothing matches this filter."}
          </p>
        ) : (
          <div className="mt-4 space-y-6">
            {groups.map((g) => (
              <div key={g.company} data-testid="company-group" data-company={g.company}>
                <h3 className="border-b border-border pb-1 text-sm font-semibold">
                  {g.company} <span className="font-normal text-muted-foreground">· {g.contacts.length}</span>
                </h3>
                <div className="mt-2 space-y-3">
                  {g.contacts.map((c) => (
                    <ContactCard
                      key={c.id}
                      contact={c}
                      rows={byContact.get(c.id) ?? []}
                      today={today}
                      hydrated={hydrated}
                      onContact={(next) => setContacts((cs) => cs.map((x) => (x.id === next.id ? next : x)))}
                      onRow={(next) => setOutreach((os) => os.map((x) => (x.id === next.id ? next : x)))}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function QueuePanel({
  queue,
  onCopyPrompt,
  pending,
  hydrated,
  onChanged,
}: {
  queue: QueueRow[];
  onCopyPrompt: (mode: "outreach" | "networking") => void;
  pending: boolean;
  hydrated: boolean;
  onChanged: () => void;
}) {
  const { cancelQueueItem, queueCompanyResearch } = useActions();
  const [company, setCompany] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const waiting = queue.filter((i) => i.status === "open" || i.status === "claimed").length;

  function research(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await queueCompanyResearch(company);
      if (r.error) return setNote(r.error);
      setNote(r.already ? `${company} is already queued.` : `Queued ${company} for networking.`);
      setCompany("");
      onChanged();
    });
  }

  function cancel(id: string) {
    start(async () => {
      const r = await cancelQueueItem(id);
      if (r.error) setNote(r.error);
      onChanged();
    });
  }

  return (
    <section data-testid="outreach-queue">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold">Queue</h2>
        <span className="text-sm text-muted-foreground">{waiting ? `${waiting} waiting for your AI` : "Nothing waiting"}</span>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" onClick={() => onCopyPrompt("outreach")} disabled={!hydrated || pending} data-testid="copy-outreach-queue-prompt">
            Copy Outreach prompt
          </Button>
          <Button size="sm" variant="outline" onClick={() => onCopyPrompt("networking")} disabled={!hydrated || pending}>
            Copy Networking prompt
          </Button>
        </div>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Click &quot;Draft outreach&quot; on a lead to add it here. Your AI picks up each item once, finds people on public pages and saves drafts. It never sends anything.
      </p>

      {queue.length > 0 && (
        <ul className="mt-3 divide-y divide-border rounded-md border border-border text-sm">
          {queue.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2" data-testid="queue-item" data-status={i.status}>
              <span className={`inline-block size-2 rounded-full ${QUEUE_TONE[i.status]}`} aria-hidden />
              <span className="w-24 text-xs text-muted-foreground">{QUEUE_LABEL[i.status]}</span>
              <span className="font-medium">{i.company}</span>
              <span className="text-muted-foreground">{i.kind === "research_company" ? "Networking" : (i.role ?? "")}</span>
              {i.note && <span className="text-xs text-muted-foreground">· {i.note}</span>}
              <span className="ml-auto text-xs text-muted-foreground">
                <LocalTime iso={i.at} />
              </span>
              {(i.status === "open" || i.status === "claimed") && (
                <Button size="xs" variant="ghost" onClick={() => cancel(i.id)} disabled={!hydrated || busy}>
                  Cancel
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={research} className="mt-3 flex flex-wrap items-center gap-2">
        <label htmlFor="research-company" className="text-sm">
          Networking: people to know at
        </label>
        <input
          id="research-company"
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          placeholder="Company name"
          className="h-8 w-56 rounded-md border border-border bg-background px-2 text-sm"
          data-testid="research-company-input"
        />
        <Button size="sm" variant="outline" type="submit" disabled={!hydrated || busy || !company.trim()}>
          Queue company
        </Button>
        {note && (
          <span className="text-xs" role="status">
            {note}
          </span>
        )}
      </form>
    </section>
  );
}

function ContactCard({
  contact: c,
  rows,
  today,
  hydrated,
  onContact,
  onRow,
}: {
  contact: ContactRow;
  rows: OutreachRow[];
  today: string;
  hydrated: boolean;
  onContact: (c: ContactRow) => void;
  onRow: (o: OutreachRow) => void;
}) {
  const { confirmContact } = useActions();
  const [busy, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const unconfirmed = needsConfirm(c);

  function confirm(yes: boolean) {
    start(async () => {
      const r = await confirmContact(c.id, yes);
      if (r.error) return setErr(r.error);
      onContact({ ...c, confirmed_at: r.confirmedAt ?? null });
    });
  }

  return (
    <div className="rounded-md border border-border p-3" data-testid="contact-card" data-contact={c.name} data-confirmed={unconfirmed ? "false" : "true"}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-medium">{c.name}</span>
        {c.title && <span className="text-sm text-muted-foreground">{c.title}</span>}
        <span className="rounded bg-accent px-1.5 text-xs">{CONTACT_TYPE_LABEL[c.contact_type] ?? c.contact_type}</span>
        {unconfirmed ? (
          <span className="rounded bg-sky-400/15 px-1.5 text-xs text-sky-700 dark:text-sky-300">Found by your AI: check the source, then confirm</span>
        ) : c.source === "ai" ? (
          <span className="text-xs text-emerald-600 dark:text-emerald-400">Confirmed</span>
        ) : null}
        <div className="ml-auto flex flex-wrap gap-2">
          {unconfirmed && (
            <Button size="xs" onClick={() => confirm(true)} disabled={!hydrated || busy} data-testid="confirm-contact">
              Confirm contact
            </Button>
          )}
          {c.linkedin_url && (
            <Button size="xs" variant="outline" asChild>
              <a href={c.linkedin_url} target="_blank" rel="noopener noreferrer" data-testid="open-linkedin">
                Open LinkedIn profile ↗
              </a>
            </Button>
          )}
        </div>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-muted-foreground">
        {c.source_url && (
          <a href={c.source_url} target="_blank" rel="noopener noreferrer" className="text-highlight underline-offset-4 hover:underline" data-testid="contact-source">
            Source: {hostOf(c.source_url)} ↗
          </a>
        )}
        {c.email && <span>{c.email}</span>}
        {!c.source_url && c.source && <span>From {c.source}</span>}
      </div>
      {c.notes && <p className="mt-1 text-sm">{c.notes}</p>}
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}

      {rows.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">No drafts yet.</p>
      ) : (
        <div className="mt-3 space-y-3">
          {rows.map((o) => (
            <OutreachItem key={o.id} row={o} today={today} hydrated={hydrated} unconfirmed={unconfirmed} onRow={onRow} />
          ))}
        </div>
      )}
    </div>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function OutreachItem({ row: o, today, hydrated, unconfirmed, onRow }: { row: OutreachRow; today: string; hydrated: boolean; unconfirmed: boolean; onRow: (o: OutreachRow) => void }) {
  const { saveOutreachNotes, setOutreachStatus } = useActions();
  const [busy, start] = useTransition();
  const [notes, setNotes, savedNotes] = useServerDraft(o.notes ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const due = isFollowUpDue(o, today);

  function status(next: string) {
    start(async () => {
      const r = await setOutreachStatus(o.id, next, today);
      if (r.error || !r.row) return setMsg(r.error ?? "Couldn't update.");
      onRow({ ...o, ...r.row, status: r.row.status as OutreachStatus });
      setMsg(next === "sent" && r.row.follow_up_due ? `Marked sent. Follow up on ${r.row.follow_up_due}.` : null);
    });
  }

  function saveNotes() {
    if ((o.notes ?? "") === notes) return;
    start(async () => {
      const r = await saveOutreachNotes(o.id, notes);
      if (r.error) return setMsg(r.error);
      savedNotes(notes);
      onRow({ ...o, notes: notes.trim() || null });
      setMsg("Notes saved.");
    });
  }

  const toSend = o.status === "drafted" || o.status === "ready_to_send" || o.status === "to_find";

  return (
    <div className={`rounded border p-3 ${due ? "border-amber-400" : "border-border"}`} data-testid="outreach-item" data-status={o.status} data-channel={o.channel}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{CHANNEL_LABEL[o.channel] ?? o.channel}</span>
        {o.role_title && <span className="text-muted-foreground">· {o.role_title}</span>}
        <select
          value={o.status}
          onChange={(e) => status(e.target.value)}
          disabled={!hydrated || busy}
          aria-label="Outreach status"
          className="ml-auto h-7 rounded-md border border-border bg-background px-1 text-xs"
          data-testid="outreach-status"
        >
          {OUTREACH_STATUSES.map((s) => (
            <option key={s} value={s}>
              {OUTREACH_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        {toSend && (
          <Button size="xs" variant="outline" onClick={() => status("sent")} disabled={!hydrated || busy} data-testid="mark-sent">
            I sent it
          </Button>
        )}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-muted-foreground">
        {o.date_sent && <span data-testid="date-sent">Sent {o.date_sent}</span>}
        {o.follow_up_due && (
          <span data-testid="follow-up-due" className={due ? "font-medium text-amber-600 dark:text-amber-300" : ""}>
            {due ? "Follow-up due" : "Follow up"} {o.follow_up_due}
          </span>
        )}
      </div>
      {unconfirmed && toSend && (
        <p className="mt-2 text-xs text-sky-700 dark:text-sky-300" data-testid="unconfirmed-warning">
          Confirm this person (check the source link) before you send.
        </p>
      )}

      {o.connection_note !== null && (
        <NoteDraft
          rowId={o.id}
          initial={o.connection_note}
          hydrated={hydrated}
          onSaved={(text) => onRow({ ...o, connection_note: text, status: o.status === "drafted" || o.status === "to_find" ? "ready_to_send" : o.status })}
        />
      )}
      {o.follow_up_message && <Draft label="After they accept" text={o.follow_up_message} hydrated={hydrated} testId="draft-followup" />}
      {o.email_subject && <Draft label="Email subject" text={o.email_subject} hydrated={hydrated} testId="draft-email-subject" />}
      {o.email_body && <Draft label="Email" text={o.email_body} hydrated={hydrated} testId="draft-email-body" />}

      <div className="mt-2">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={saveNotes}
          rows={1}
          maxLength={2000}
          placeholder="Your notes (saved when you click away)"
          aria-label="Notes"
          className="w-full resize-y rounded-md border border-border bg-background px-2 py-1 text-xs"
          data-testid="outreach-notes"
        />
      </div>
      {msg && (
        <p className="mt-1 text-xs" role="status" data-testid="outreach-item-msg">
          {msg}
        </p>
      )}
    </div>
  );
}

function Draft({ label, text, hydrated, testId }: { label: string; text: string; hydrated: boolean; testId: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="mt-2" data-testid={testId}>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>{label}</span>
        <Button size="xs" variant="outline" className="ml-auto" onClick={copy} disabled={!hydrated} data-testid="copy-draft">
          {copied ? "Copied" : "Copy draft"}
        </Button>
      </div>
      <p className="mt-1 whitespace-pre-wrap rounded bg-accent/40 px-2 py-1.5 text-sm">{text}</p>
    </div>
  );
}

/** The LinkedIn note: editable, with a live count against the 300-character limit. Saved when you click away. */
function NoteDraft({ rowId, initial, hydrated, onSaved }: { rowId: string; initial: string; hydrated: boolean; onSaved: (text: string) => void }) {
  const { saveConnectionNote } = useActions();
  const [text, setText, savedText] = useServerDraft(initial);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const over = text.trim().length > NOTE_LIMIT;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  function save() {
    if (text === initial) return;
    if (over) return setErr(`Shorten it to ${NOTE_LIMIT} characters to save.`);
    start(async () => {
      const r = await saveConnectionNote(rowId, text);
      if (r.error) return setErr(r.error);
      setErr(null);
      savedText(text);
      onSaved(text.trim());
    });
  }

  return (
    <div className="mt-2" data-testid="draft-note">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>LinkedIn note</span>
        <span className={over ? "font-medium text-red-600" : ""} data-testid="char-count">
          {text.trim().length} / {NOTE_LIMIT}
        </span>
        <Button size="xs" variant="outline" className="ml-auto" onClick={copy} disabled={!hydrated || over} data-testid="copy-draft">
          {copied ? "Copied" : "Copy draft"}
        </Button>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        rows={3}
        disabled={!hydrated || busy}
        aria-label="LinkedIn note"
        className="mt-1 w-full resize-y rounded bg-accent/40 px-2 py-1.5 text-sm"
        data-testid="note-text"
      />
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  );
}
