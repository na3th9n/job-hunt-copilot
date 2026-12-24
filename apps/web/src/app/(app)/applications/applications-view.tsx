"use client";
import { useActions } from "@/components/app-env";
import { useCallback, useMemo, useState, useTransition } from "react";
import type { ColumnDef, SortingState } from "@tanstack/react-table";
import { PageHeader } from "@/components/page-header";
import { DataTable, Kbd } from "@/components/data-table";
import { FilterSelect, SearchBox } from "@/components/filter-select";
import { Button } from "@/components/ui/button";
import { StatusDot } from "@/lib/labels";
import { useHotkeys } from "@/lib/use-hotkeys";
import { useServerDraft, useServerState } from "@/lib/use-server-state";

export type ApplicationRow = {
  id: string;
  company_name: string;
  position: string;
  date_applied: string | null;
  status: string;
  notes: string | null;
  last_activity_at: string | null;
  created_at: string;
  lead_id: string | null;
};
export type EventRow = { id: string; application_id: string; type: string; occurred_at: string; summary: string | null };
/** How each application_events type reads in the timeline (email events come from the tracking run, M6). */
const EVENT_LABELS: Record<string, string> = {
  confirmation: "Application received",
  rejection: "Rejection email",
  oa: "Online assessment",
  interview: "Interview",
  offer: "Offer",
  auto_rejected: "Assumed rejected",
  manual: "Email",
};

export type StatusRow = { key: string; label: string; sort_order: number; is_terminal: boolean };

/** "2026-01-15" → "Jan 15, 2026" without time-zone shifts. */
const day = (d: string | null) =>
  d ? new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "–";

export function ApplicationsView({
  initialApps,
  events,
  statuses,
}: {
  initialApps: ApplicationRow[];
  events: EventRow[];
  statuses: StatusRow[];
}) {
  const [apps, setApps] = useServerState(initialApps);
  const [status, setStatus] = useState("active");
  const [query, setQuery] = useState("");
  const [sorting, setSorting] = useState<SortingState>([{ id: "date_applied", desc: true }]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [order, setOrder] = useState<string[]>([]);
  const [panelOpen, setPanelOpen] = useState(true);

  const label = useMemo(() => Object.fromEntries(statuses.map((s) => [s.key, s.label])), [statuses]);
  const terminal = useMemo(() => new Set(statuses.filter((s) => s.is_terminal).map((s) => s.key)), [statuses]);
  const rank = useMemo(() => Object.fromEntries(statuses.map((s) => [s.key, s.sort_order])), [statuses]);
  const eventsByApp = useMemo(() => {
    const m = new Map<string, EventRow[]>();
    for (const e of events) m.set(e.application_id, [...(m.get(e.application_id) ?? []), e]);
    return m;
  }, [events]);

  const columns = useMemo<ColumnDef<ApplicationRow, unknown>[]>(
    () => [
      { accessorKey: "company_name", header: "Company", size: 190, cell: ({ getValue }) => <span className="font-medium">{getValue() as string}</span> },
      { accessorKey: "position", header: "Position" },
      {
        accessorKey: "status",
        header: "Status",
        size: 160,
        sortingFn: (a, b) => (rank[a.original.status] ?? 0) - (rank[b.original.status] ?? 0),
        cell: ({ row }) => (
          <span className="flex items-center gap-1.5" data-testid="app-status">
            <StatusDot status={row.original.status} />
            {label[row.original.status] ?? row.original.status}
          </span>
        ),
      },
      {
        accessorKey: "date_applied",
        header: "Applied",
        size: 110,
        sortUndefined: "last",
        accessorFn: (r) => r.date_applied ?? undefined,
        cell: ({ row }) => <span className="text-muted-foreground">{day(row.original.date_applied)}</span>,
      },
    ],
    [label, rank],
  );

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const a of apps) c[a.status] = (c[a.status] ?? 0) + 1;
    return c;
  }, [apps]);
  const activeCount = apps.filter((a) => !terminal.has(a.status)).length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return apps.filter(
      (a) =>
        (status === "" || (status === "active" ? !terminal.has(a.status) : a.status === status)) &&
        (!q || `${a.company_name} ${a.position} ${a.notes ?? ""}`.toLowerCase().includes(q)),
    );
  }, [apps, status, query, terminal]);

  const onRowsChange = useCallback((ids: string[]) => setOrder(ids), []);
  // The row with unsaved notes stays open even if a status change drops it from the list.
  const [editingId, setEditingId] = useState<string | null>(null);
  const effectiveId = selectedId && (order.includes(selectedId) || selectedId === editingId) ? selectedId : (order[0] ?? null);
  const selected = apps.find((a) => a.id === effectiveId) ?? null;
  const move = (delta: number) => {
    if (!order.length) return;
    const i = effectiveId ? order.indexOf(effectiveId) : -1;
    setSelectedId(order[Math.min(order.length - 1, Math.max(0, i + delta))]!);
  };

  useHotkeys({
    j: () => move(1),
    ArrowDown: () => move(1),
    k: () => move(-1),
    ArrowUp: () => move(-1),
    Enter: () => setPanelOpen(true),
    Escape: () => setPanelOpen(false),
    "/": () => document.getElementById("app-search")?.focus(),
    e: () => {
      setPanelOpen(true);
      setTimeout(() => document.getElementById("app-notes")?.focus(), 0);
    },
  });

  const statusOptions = [
    { value: "active", label: `Active (${activeCount})` },
    { value: "", label: `All (${apps.length})` },
    ...statuses.filter((s) => counts[s.key]).map((s) => ({ value: s.key, label: `${s.label} (${counts[s.key]})` })),
  ];

  return (
    <div>
      <PageHeader
        title="Applications"
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              {filtered.length} shown · {apps.length} total
            </span>
            <span className="flex items-center gap-1">
              <Kbd>j</Kbd>
              <Kbd>k</Kbd> move
            </span>
            <span className="flex items-center gap-1">
              <Kbd>e</Kbd> edit notes
            </span>
          </span>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchBox id="app-search" value={query} onChange={setQuery} />
        <FilterSelect label="Status" value={status} onChange={setStatus} options={statusOptions} />
      </div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <DataTable
            data={filtered}
            columns={columns}
            sorting={sorting}
            onSortingChange={setSorting}
            selectedId={effectiveId}
            onSelect={(id) => {
              setSelectedId(id);
              setPanelOpen(true);
            }}
            onRowsChange={onRowsChange}
            empty={apps.length ? "No applications match these filters." : "No applications yet. Import your Sheet on the Import page."}
          />
        </div>
        {panelOpen && selected && (
          <ApplicationPanel
            key={selected.id}
            onEditing={(editing) => {
              // Pin the row being typed in: newer applications must not swap the panel.
              if (editing) setSelectedId(selected.id);
              setEditingId(editing ? selected.id : null);
            }}
            app={selected}
            statusLabel={label[selected.status] ?? selected.status}
            events={eventsByApp.get(selected.id) ?? []}
            onSaved={(notes) => setApps((all) => all.map((a) => (a.id === selected.id ? { ...a, notes } : a)))}
            onClose={() => setPanelOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

function ApplicationPanel({
  app,
  statusLabel,
  events,
  onSaved,
  onEditing,
  onClose,
}: {
  app: ApplicationRow;
  statusLabel: string;
  events: EventRow[];
  onSaved: (notes: string | null) => void;
  onEditing: (editing: boolean) => void;
  onClose: () => void;
}) {
  const { saveApplicationNotes } = useActions();
  const [notes, setNotes, savedNotes] = useServerDraft(app.notes ?? "");
  const [state, setState] = useState<"idle" | "saved" | string>("idle");
  const [pending, startTransition] = useTransition();
  const dirty = notes !== (app.notes ?? "");

  const save = () =>
    startTransition(async () => {
      const res = await saveApplicationNotes(app.id, notes);
      if (res.error) setState(res.error);
      else {
        setState("saved");
        savedNotes(notes);
        onEditing(false);
        onSaved(notes.trim() === "" ? null : notes);
      }
    });

  const timeline = [
    ...(app.date_applied ? [{ id: "applied", at: app.date_applied, text: "Applied" }] : []),
    ...events.map((e) => {
      const kind = EVENT_LABELS[e.type] ?? e.type;
      // The auto-reject note already says what happened; don't repeat the label.
      const text = e.type === "auto_rejected" ? (e.summary ?? kind) : e.summary ? `${kind}: ${e.summary}` : kind;
      return { id: e.id, at: e.occurred_at, text };
    }),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <aside className="w-full shrink-0 rounded-md border border-border bg-card p-4 lg:sticky lg:top-4 lg:w-[380px]" data-testid="side-panel" aria-label="Application details">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs text-muted-foreground">{app.company_name}</div>
          <h2 className="mt-1 text-base font-semibold leading-snug">{app.position}</h2>
        </div>
        <button onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Close panel">
          ✕
        </button>
      </div>
      <div className="mt-3 flex items-center gap-1.5 text-xs">
        <StatusDot status={app.status} /> {statusLabel}
      </div>

      <div className="mt-5 border-t border-border pt-4">
        <div className="text-xs font-medium text-muted-foreground">Timeline</div>
        {timeline.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">No dated events yet. Your AI&apos;s tracking run adds emails here.</p>
        ) : (
          <ol className="mt-2 space-y-1.5 border-l border-border pl-3 text-xs">
            {timeline.map((t) => (
              <li key={t.id}>
                <span className="text-muted-foreground">{day(t.at)}</span> · {t.text}
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="mt-5 border-t border-border pt-4">
        <label htmlFor="app-notes" className="text-xs font-medium text-muted-foreground">
          Notes
        </label>
        <textarea
          id="app-notes"
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            onEditing(e.target.value !== (app.notes ?? ""));
            setState("idle");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
          }}
          rows={6}
          className="mt-2 w-full resize-y rounded-md border border-border bg-background p-2 text-sm leading-relaxed outline-none focus:border-highlight"
        />
        <div className="mt-2 flex items-center gap-3">
          <Button size="sm" onClick={save} disabled={!dirty || pending}>
            {pending ? "Saving…" : "Save notes"}
          </Button>
          <span className="text-xs text-muted-foreground" role="status">
            {state === "saved" ? "Saved" : state !== "idle" ? state : dirty ? "⌘↵ to save" : ""}
          </span>
        </div>
      </div>
    </aside>
  );
}
