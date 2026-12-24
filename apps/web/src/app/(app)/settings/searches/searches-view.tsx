"use client";
import { useActions } from "@/components/app-env";
import {
  SCORE_FACTORS,
  SCORE_FACTOR_LABELS,
  SENIORITY,
  SENIORITY_LABELS,
  SOURCES,
  SOURCE_LABELS,
  SearchSettings,
  type SearchSettingsInput,
} from "@jhc/shared";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { LocalTime } from "@/components/local-time";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import { Field, LinesField, Section, inputCls, toLines } from "../fields";

export type Search = { id: string; name: string; settings: SearchSettingsInput; enabled: boolean; version: number; created_at: string };
export type Version = { id: string; search_config_id: string; version: number; settings: { name?: string; settings?: SearchSettingsInput }; created_at: string };

/** Fills in defaults for settings saved by older versions of the app. */
const normalize = (s: SearchSettingsInput) => {
  const r = SearchSettings.safeParse(s ?? {});
  return r.success ? r.data : SearchSettings.parse({});
};

export function SearchesView({ searches, versions }: { searches: Search[]; versions: Version[] }) {
  const { copySearch, deleteSearch, newSearch, restoreVersion, saveSearch, setSearchEnabled } = useActions();
  const hydrated = useHydrated();
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(searches[0]?.id ?? null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const current = searches.find((s) => s.id === selected) ?? searches[0] ?? null;

  function run(fn: () => Promise<{ error?: string; id?: string }>, done: string) {
    setError(null);
    setStatus(null);
    start(async () => {
      const res = await fn();
      if (res.error) setError(res.error);
      else {
        setStatus(done);
        if (res.id) setSelected(res.id);
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-4" data-testid="searches" data-hydrated={hydrated ? "" : undefined}>
      <p className="text-sm text-muted-foreground">
        Your AI uses these to look for jobs (from Milestone 4). Each save keeps the old version, so you can roll back.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {searches.map((s) => (
          <button
            key={s.id}
            onClick={() => setSelected(s.id)}
            data-testid="search-tab"
            className={`rounded-md border px-3 py-1.5 text-sm ${current?.id === s.id ? "border-foreground font-medium" : "border-border text-muted-foreground hover:text-foreground"}`}
          >
            {s.name}
            {!s.enabled && <span className="ml-1 text-xs">(off)</span>}
          </button>
        ))}
        <Button variant="outline" size="sm" disabled={pending} onClick={() => run(() => newSearch(searches.length ? "New search" : "My search"), "New search created.")}>
          New search
        </Button>
      </div>
      {error && (
        <p role="alert" data-testid="form-error" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {status && !pending && (
        <p role="status" data-testid="search-status" className="text-sm text-muted-foreground">
          {status}
        </p>
      )}
      {!current ? (
        <p className="text-sm text-muted-foreground" data-testid="no-searches">
          No searches yet. Press New search to start one from your profile.
        </p>
      ) : (
        <SearchEditor
          key={`${current.id}:${current.version}`}
          search={current}
          versions={versions.filter((v) => v.search_config_id === current.id)}
          pending={pending}
          onSave={(name, settings) => run(() => saveSearch(current.id, name, settings), "Saved.")}
          onCopy={() => run(() => copySearch(current.id), "Copied. You're now editing the copy.")}
          onToggle={() => run(() => setSearchEnabled(current.id, !current.enabled), current.enabled ? "Turned off." : "Turned on.")}
          onDelete={() => {
            if (confirm(`Delete "${current.name}" and its history?`)) run(async () => ({ ...(await deleteSearch(current.id)), id: undefined }), "Deleted.");
          }}
          onRestore={(id) => run(() => restoreVersion(id), "Restored as a new version.")}
        />
      )}
    </div>
  );
}

function SearchEditor({
  search,
  versions,
  pending,
  onSave,
  onCopy,
  onToggle,
  onDelete,
  onRestore,
}: {
  search: Search;
  versions: Version[];
  pending: boolean;
  onSave: (name: string, settings: unknown) => void;
  onCopy: () => void;
  onToggle: () => void;
  onDelete: () => void;
  onRestore: (versionId: string) => void;
}) {
  const s0 = normalize(search.settings);
  const [name, setName] = useState(search.name);
  const [s, setS] = useState(s0);
  const [text, setText] = useState({
    tracks: s0.tracks.join("\n"),
    includeKeywords: s0.includeKeywords.join("\n"),
    excludeKeywords: s0.excludeKeywords.join("\n"),
    locations: s0.locations.join("\n"),
    atsBoards: s0.atsBoards.join("\n"),
    excludedIndustries: s0.excludedIndustries.join("\n"),
    excludedCompanies: s0.excludedCompanies.join("\n"),
  });
  const setT = (k: keyof typeof text) => (v: string) => setText((t) => ({ ...t, [k]: v }));
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const num = (v: string) => (v === "" ? 0 : Number(v));

  function save() {
    onSave(name, {
      ...s,
      tracks: toLines(text.tracks),
      includeKeywords: toLines(text.includeKeywords),
      excludeKeywords: toLines(text.excludeKeywords),
      locations: toLines(text.locations),
      atsBoards: toLines(text.atsBoards),
      excludedIndustries: toLines(text.excludedIndustries),
      excludedCompanies: toLines(text.excludedCompanies),
    });
  }

  return (
    <form
      className="space-y-5"
      data-testid="search-editor"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-60 flex-1">
          <Field label="Name">
            <input data-testid="search-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={onCopy} disabled={pending}>
          Copy
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onToggle} disabled={pending}>
          {search.enabled ? "Turn off" : "Turn on"}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onDelete} disabled={pending}>
          Delete
        </Button>
      </div>

      <Section title="What to look for">
        <div className="grid grid-cols-2 gap-4">
          <LinesField name="tracks" label="Role tracks (ranked)" value={text.tracks} onChange={setT("tracks")} />
          <LinesField name="locations" label="Locations (ranked)" value={text.locations} onChange={setT("locations")} />
          <LinesField name="includeKeywords" label="Title must include one of" hint="One per line. Empty = any title." value={text.includeKeywords} onChange={setT("includeKeywords")} />
          <LinesField name="excludeKeywords" label="Skip titles with" value={text.excludeKeywords} onChange={setT("excludeKeywords")} />
        </div>
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">Seniority</legend>
          <div className="flex flex-wrap gap-4 text-sm">
            {SENIORITY.map((v) => (
              <label key={v} className="flex items-center gap-1.5">
                <input type="checkbox" checked={s.seniority.includes(v)} onChange={() => setS({ ...s, seniority: toggle(s.seniority, v) })} />
                {SENIORITY_LABELS[v]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Most years of experience asked for">
            <input type="number" min={0} max={10} className={inputCls} value={s.maxYearsExperience} onChange={(e) => setS({ ...s, maxYearsExperience: num(e.target.value) })} />
          </Field>
          <Field label="Remote">
            <select className={inputCls} value={s.remote} onChange={(e) => setS({ ...s, remote: e.target.value as typeof s.remote })}>
              <option value="any">Any</option>
              <option value="onsite_or_hybrid">On-site or hybrid only</option>
              <option value="remote_only">Remote only</option>
            </select>
          </Field>
        </div>
      </Section>

      <Section title="Sources and schedule">
        <fieldset className="space-y-1.5 text-sm" data-testid="sources">
          {SOURCES.map((v) => (
            <label key={v} className="flex items-center gap-1.5">
              <input type="checkbox" name={`source-${v}`} checked={s.sources.includes(v)} onChange={() => setS({ ...s, sources: toggle(s.sources, v) })} />
              {SOURCE_LABELS[v]}
            </label>
          ))}
        </fieldset>
        <div className="grid grid-cols-2 gap-4">
          <Field label="How often">
            <select className={inputCls} value={s.schedule.frequency} onChange={(e) => setS({ ...s, schedule: { ...s.schedule, frequency: e.target.value as typeof s.schedule.frequency } })}>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="manual">Only when I ask</option>
            </select>
          </Field>
          <Field label="Time of day">
            <input type="time" className={inputCls} value={s.schedule.time} onChange={(e) => setS({ ...s, schedule: { ...s.schedule, time: e.target.value } })} />
          </Field>
        </div>
      </Section>

      <details className="rounded-md border border-border p-4" data-testid="advanced">
        <summary className="cursor-pointer text-base font-semibold">Advanced</summary>
        <div className="mt-4 space-y-5">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Score weights (0–10: how much each factor counts)</legend>
            <div className="grid grid-cols-4 gap-3">
              {SCORE_FACTORS.map((k) => (
                <Field key={k} label={SCORE_FACTOR_LABELS[k]}>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={10}
                    name={`weight-${k}`}
                    className={inputCls}
                    value={s.weights[k]}
                    onChange={(e) => setS({ ...s, weights: { ...s.weights, [k]: num(e.target.value) } })}
                  />
                </Field>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Priority 1 from score" hint="Out of 100.">
              <input type="number" min={0} max={100} className={inputCls} value={s.bands.band1} onChange={(e) => setS({ ...s, bands: { ...s.bands, band1: num(e.target.value) } })} />
            </Field>
            <Field label="Priority 2 from score" hint="Lower scores are priority 3.">
              <input type="number" min={0} max={100} className={inputCls} value={s.bands.band2} onChange={(e) => setS({ ...s, bands: { ...s.bands, band2: num(e.target.value) } })} />
            </Field>
            <Field label="Look back (days)">
              <input type="number" min={1} max={60} className={inputCls} value={s.lookbackDays} onChange={(e) => setS({ ...s, lookbackDays: num(e.target.value) })} />
            </Field>
            <Field label="Leads expire after (days)">
              <input type="number" min={1} max={120} className={inputCls} value={s.expiryDays} onChange={(e) => setS({ ...s, expiryDays: num(e.target.value) })} />
            </Field>
            <Field label="Most new leads per run">
              <input type="number" min={1} max={200} className={inputCls} value={s.maxLeadsPerRun} onChange={(e) => setS({ ...s, maxLeadsPerRun: num(e.target.value) })} />
            </Field>
            <Field label="Minimum pay (per year)">
              <input
                inputMode="numeric"
                className={inputCls}
                value={s.minComp ?? ""}
                onChange={(e) => setS({ ...s, minComp: e.target.value.trim() === "" ? null : num(e.target.value.replace(/[,$\s]/g, "")) })}
              />
            </Field>
            <LinesField name="excludedIndustries" label="Excluded industries" value={text.excludedIndustries} onChange={setT("excludedIndustries")} />
            <LinesField name="excludedCompanies" label="Excluded companies" value={text.excludedCompanies} onChange={setT("excludedCompanies")} />
          </div>
          <LinesField name="atsBoards" label="Company job boards to watch" hint='One per line, like "greenhouse/stripe", "ashby/linear" or "lever/plaid".' value={text.atsBoards} onChange={setT("atsBoards")} />
          <Field label="Custom instructions for your AI" hint='For example "skip roles that need a security clearance".'>
            <textarea className={inputCls} rows={3} value={s.customInstructions} onChange={(e) => setS({ ...s, customInstructions: e.target.value })} />
          </Field>
        </div>
      </details>

      <div className="sticky bottom-0 flex items-center gap-3 border-t border-border bg-background py-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save search"}
        </Button>
        <span className="text-sm text-muted-foreground">Version {search.version}</span>
      </div>

      <Section title="History">
        <ul className="divide-y divide-border text-sm" data-testid="history">
          {versions.map((v) => (
            <li key={v.id} className="flex items-center justify-between py-2" data-testid="history-row">
              <span>
                Version {v.version}
                {v.version === search.version && <span className="ml-2 text-muted-foreground">(current)</span>}
                <span className="ml-3 text-muted-foreground">
                  <LocalTime iso={v.created_at} />
                </span>
              </span>
              {v.version !== search.version && (
                <Button type="button" variant="outline" size="xs" disabled={pending} onClick={() => onRestore(v.id)}>
                  Restore
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Section>
    </form>
  );
}
