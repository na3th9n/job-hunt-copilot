"use client";
import { useActions } from "@/components/app-env";
import { useState, useTransition } from "react";
import { IMPORT_KIND_LABELS, type ImportKind } from "@jhc/core/labels";
import type { ImportOutcome, ImportPreview } from "@jhc/core";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";

type FileState = {
  id: string;
  name: string;
  text: string;
  kind: ImportKind | null;
  preview?: ImportPreview;
  outcome?: ImportOutcome;
  error?: string;
  busy?: boolean;
};

const KIND_OPTIONS = Object.entries(IMPORT_KIND_LABELS) as Array<[ImportKind, string]>;

export function ImportView() {
  const { importCsv, previewCsv } = useActions();
  const [files, setFiles] = useState<FileState[]>([]);
  const [, startTransition] = useTransition();
  const hydrated = useHydrated();

  const update = (id: string, patch: Partial<FileState>) => setFiles((all) => all.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  const runPreview = (f: Pick<FileState, "id" | "text" | "kind">) => {
    update(f.id, { busy: true, error: undefined, outcome: undefined });
    startTransition(async () => {
      const res = await previewCsv(f.text, f.kind);
      if (res.ok) update(f.id, { busy: false, preview: res.value, kind: res.value.kind });
      else update(f.id, { busy: false, error: res.error, preview: undefined });
    });
  };

  const onFiles = async (list: FileList | null) => {
    if (!list) return;
    const added: FileState[] = [];
    for (const file of Array.from(list)) {
      added.push({ id: crypto.randomUUID(), name: file.name, text: await file.text(), kind: null });
    }
    setFiles((all) => [...added, ...all]);
    added.forEach(runPreview);
  };

  const runImport = (f: FileState) => {
    if (!f.kind) return;
    update(f.id, { busy: true, error: undefined });
    startTransition(async () => {
      const res = await importCsv(f.text, f.kind!);
      if (res.ok) update(f.id, { busy: false, outcome: res.value, preview: res.value });
      else update(f.id, { busy: false, error: res.error });
    });
  };

  return (
    <div className="space-y-4">
      <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border p-8 text-center hover:border-highlight">
        <span className="text-base font-semibold">Choose CSV files</span>
        <span className="text-xs text-muted-foreground">One or more tabs at once. Nothing is saved until you press Import.</span>
        <input
          type="file"
          accept=".csv,text/csv"
          multiple
          className="sr-only"
          data-testid="csv-input"
          data-hydrated={hydrated || undefined}
          onChange={(e) => {
            void onFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </label>

      {files.map((f) => (
        <section key={f.id} className="rounded-md border border-border bg-card p-4" data-testid="import-file">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate font-medium">{f.name}</div>
              <label className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                Tab
                <select
                  aria-label="Sheet tab"
                  value={f.kind ?? ""}
                  onChange={(e) => {
                    const kind = (e.target.value || null) as ImportKind | null;
                    update(f.id, { kind });
                    runPreview({ ...f, kind });
                  }}
                  className="h-8 rounded-md border border-border bg-background px-2 text-sm text-foreground"
                >
                  <option value="">Pick…</option>
                  {KIND_OPTIONS.map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setFiles((all) => all.filter((x) => x.id !== f.id))}>
                Remove
              </Button>
              <Button
                size="sm"
                onClick={() => runImport(f)}
                disabled={!f.preview || f.busy || f.preview.new === 0 || Boolean(f.outcome)}
              >
                {f.busy ? "Working…" : f.outcome ? "Imported" : `Import ${f.preview?.new ?? ""} new`}
              </Button>
            </div>
          </div>

          {f.error && <p className="mt-3 text-xs text-destructive">{f.error}</p>}

          {f.preview && (
            <>
              <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border text-xs sm:grid-cols-5" data-testid="import-counts">
                <Count label="Rows read" value={f.preview.total} />
                <Count label="New" value={f.preview.new} strong />
                <Count label="Already imported" value={f.preview.alreadyImported} />
                <Count label="Repeated in file" value={f.preview.duplicatesInFile} />
                <Count label="Can't read" value={f.preview.errors.length} warn={f.preview.errors.length > 0} />
              </dl>
              {f.outcome && (
                <p className="mt-3 text-sm text-emerald-700 dark:text-emerald-400" role="status">
                  ✓ Imported {f.outcome.inserted} {f.outcome.inserted === 1 ? "row" : "rows"}
                  {f.preview.blank > 0 && ` · ${f.preview.blank} empty rows ignored`}
                </p>
              )}
              {f.preview.errors.length > 0 && (
                <details className="mt-3 text-xs" open={f.preview.errors.length <= 10}>
                  <summary className="cursor-pointer text-muted-foreground">
                    Rows that can&apos;t be read ({f.preview.errors.length}). Fix them in the Sheet and import again; the rest won&apos;t duplicate.
                  </summary>
                  <table className="mt-2 w-full overflow-hidden rounded-md border border-border">
                    <tbody>
                      {f.preview.errors.map((e) => (
                        <tr key={e.line} className="border-b border-border last:border-0 align-top">
                          <td className="w-16 px-2 py-1 text-muted-foreground">line {e.line}</td>
                          <td className="w-64 px-2 py-1 text-destructive">{e.reason}</td>
                          <td className="px-2 py-1 text-muted-foreground">{e.preview}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              )}
            </>
          )}
        </section>
      ))}
    </div>
  );
}

function Count({ label, value, strong, warn }: { label: string; value: number; strong?: boolean; warn?: boolean }) {
  return (
    <div className="bg-card p-3">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className={`mt-1 text-2xl font-semibold ${strong ? "text-highlight" : ""} ${warn ? "text-destructive" : ""}`} data-testid={`count-${label}`}>
        {value}
      </dd>
    </div>
  );
}
