"use client";
import { useActions } from "@/components/app-env";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import { useServerDraft } from "@/lib/use-server-state";

const inputCls =
  "w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/30";

function Box({ title, children, testId, hydrated }: { title: string; children: React.ReactNode; testId: string; hydrated: boolean }) {
  return (
    <section className="space-y-3 rounded-md border border-border p-4" data-testid={testId} data-hydrated={hydrated ? "" : undefined}>
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

type Msg = { ok: boolean; text: string } | null;
function Status({ msg, testId }: { msg: Msg; testId: string }) {
  if (!msg) return null;
  return (
    <p role="status" data-testid={testId} className={`text-sm ${msg.ok ? "text-muted-foreground" : "text-destructive"}`}>
      {msg.text}
    </p>
  );
}

/** Watch-list, "Network at this company" and "Add job board". */
export function CompanyActions({
  name,
  companyKey,
  watched,
  queued,
  searches,
}: {
  name: string;
  companyKey: string;
  watched: boolean;
  queued: boolean;
  searches: Array<{ id: string; name: string; boards: string[] }>;
}) {
  const { addJobBoard, networkAtCompany, unwatchCompany, watchCompany } = useActions();
  const hydrated = useHydrated();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [netMsg, setNetMsg] = useState<Msg>(null);
  const [boardMsg, setBoardMsg] = useState<Msg>(null);
  const [watchMsg, setWatchMsg] = useState<Msg>(null);
  const guess = companyKey.replace(/ /g, "");
  const [board, setBoard] = useState(`greenhouse/${guess}`);
  const [picked, setSearchId] = useState("");
  // The list can change while this page is kept hidden; fall back to the first search.
  const searchId = searches.some((s) => s.id === picked) ? picked : (searches[0]?.id ?? "");
  const boards = [...new Set(searches.flatMap((s) => s.boards))];

  return (
    <Box title="Actions" testId="company-actions" hydrated={hydrated}>
      <div className="space-y-1">
        <Button
          variant={watched ? "secondary" : "outline"}
          size="sm"
          disabled={pending}
          data-testid="watch-toggle"
          onClick={() => {
            if (watched && !confirm(`Stop watching ${name}? This also clears your tier, notes and location setting for it.`)) return;
            setWatchMsg(null);
            start(async () => {
              const res = watched ? await unwatchCompany(companyKey) : await watchCompany(name);
              if (res.error) setWatchMsg({ ok: false, text: res.error });
              else router.refresh();
            });
          }}
        >
          {watched ? "Watching (stop)" : "Add to watch-list"}
        </Button>
        <Status msg={watchMsg} testId="watch-status" />
      </div>

      <div className="space-y-1">
        <Button
          size="sm"
          disabled={pending || queued}
          data-testid="network-button"
          onClick={() => {
            setNetMsg(null);
            start(async () => {
              const res = await networkAtCompany(name);
              if (res.error) setNetMsg({ ok: false, text: res.error });
              else {
                setNetMsg({ ok: true, text: res.already ? "Already queued for your AI." : "Queued. Your AI will look for people here on its next Outreach run." });
                router.refresh();
              }
            });
          }}
        >
          {queued ? "Networking queued" : "Network at this company"}
        </Button>
        <p className="text-xs text-muted-foreground">Your AI finds people to know here from public sources (with links), even with no open role. It drafts; you send.</p>
        <Status msg={netMsg} testId="network-status" />
      </div>

      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          setBoardMsg(null);
          start(async () => {
            const res = await addJobBoard(searchId, board);
            if (res.error) setBoardMsg({ ok: false, text: res.error });
            else {
              setBoardMsg({ ok: true, text: res.already ? "That search already has this job board." : "Added. It's checked on the next run." });
              router.refresh();
            }
          });
        }}
      >
        <label className="block space-y-1">
          <span className="text-sm font-medium">Add job board</span>
          <input aria-label="Job board" className={inputCls} value={board} onChange={(e) => setBoard(e.target.value)} placeholder="greenhouse/company" />
          <span className="block text-xs text-muted-foreground">greenhouse/…, ashby/… or lever/… (the part after the board&apos;s address).</span>
        </label>
        {searches.length === 0 ? (
          <p className="text-xs text-muted-foreground">Create a search first (Settings → Searches).</p>
        ) : (
          <div className="flex gap-2">
            <select aria-label="Search" className={inputCls} value={searchId} onChange={(e) => setSearchId(e.target.value)}>
              {searches.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <Button type="submit" size="sm" variant="outline" disabled={pending || !board.trim()}>
              Add
            </Button>
          </div>
        )}
        {boards.length > 0 && <p className="text-xs text-muted-foreground">In your searches: {boards.join(", ")}</p>}
        <Status msg={boardMsg} testId="board-status" />
      </form>
    </Box>
  );
}

/** The user's own tier, "location exempt" and notes for this company. */
export function CompanyPrefsForm({
  name,
  initial,
  sharedTier,
}: {
  name: string;
  initial: { tierOverride: number | null; locationExempt: boolean; notes: string };
  sharedTier: number | null;
}) {
  const { saveCompanyPrefs } = useActions();
  const hydrated = useHydrated();
  const router = useRouter();
  const [tier, setTier, savedTier] = useServerDraft(initial.tierOverride?.toString() ?? "");
  const [exempt, setExempt, savedExempt] = useServerDraft(initial.locationExempt);
  const [notes, setNotes, savedNotes] = useServerDraft(initial.notes);
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();

  return (
    <Box title="Your settings" testId="company-prefs" hydrated={hydrated}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setMsg(null);
          start(async () => {
            const res = await saveCompanyPrefs(name, { tierOverride: tier ? Number(tier) : null, locationExempt: exempt, notes: notes.trim() || null });
            if (res.error) setMsg({ ok: false, text: res.error });
            else {
              savedTier(tier);
              savedExempt(exempt);
              savedNotes(notes);
              setMsg({ ok: true, text: "Saved." });
              router.refresh();
            }
          });
        }}
      >
        <label className="block space-y-1">
          <span className="text-sm font-medium">Tier</span>
          <select aria-label="Tier" className={inputCls} value={tier} onChange={(e) => setTier(e.target.value)}>
            <option value="">{sharedTier ? `Default (tier ${sharedTier})` : "Default (none)"}</option>
            <option value="1">Tier 1 (top)</option>
            <option value="2">Tier 2</option>
            <option value="3">Tier 3</option>
          </select>
          <span className="block text-xs text-muted-foreground">Used in your leads&apos; scores.</span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={exempt} onChange={(e) => setExempt(e.target.checked)} aria-label="Location exempt" />
          <span>
            Location exempt
            <span className="block text-xs text-muted-foreground">Keep this company&apos;s roles even outside your locations.</span>
          </span>
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Notes</span>
          <textarea aria-label="Notes" className={inputCls} rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <div className="flex items-center gap-3">
          <Button type="submit" size="sm" disabled={pending}>
            Save
          </Button>
          <Status msg={msg} testId="prefs-status" />
        </div>
        <p className="text-xs text-muted-foreground">Saving adds the company to your watch-list.</p>
      </form>
    </Box>
  );
}
