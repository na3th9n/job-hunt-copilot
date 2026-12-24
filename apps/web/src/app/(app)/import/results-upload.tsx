"use client";
import { useActions, useAppHref } from "@/components/app-env";
import Link from "next/link";
import type { UploadCallResult } from "./results-actions";
import { useState, useTransition } from "react";
import { useHydrated } from "@/lib/use-hydrated";

/** "Results file from your AI (.json)": runs the file's tool calls as you, and shows what each did. */
export function ResultsUpload() {
  const { uploadResults } = useActions();
  const href = useAppHref();
  const hydrated = useHydrated();
  const [name, setName] = useState<string | null>(null);
  const [results, setResults] = useState<UploadCallResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const onFile = async (list: FileList | null) => {
    const file = list?.[0];
    if (!file) return;
    setName(file.name);
    setResults(null);
    setError(null);
    const text = await file.text();
    start(async () => {
      const res = await uploadResults(text);
      if (res.ok) setResults(res.results);
      else setError(res.error);
    });
  };

  return (
    <section className="mt-8 space-y-3" data-testid="results-upload" data-hydrated={hydrated ? "" : undefined}>
      <div>
        <h2 className="text-base font-semibold">Results file from your AI (.json)</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          If your AI can’t use the connector or the import link, ask it to write its results to a file (the prompts say how) and upload it here.
          Leads already saved are skipped and never overwritten.{" "}
          <Link href={href("/settings/ai")} className="underline underline-offset-4">
            Prompts and setup
          </Link>
        </p>
      </div>
      <label className="flex cursor-pointer items-center gap-3 rounded-md border border-dashed border-border p-4 text-sm hover:border-highlight">
        <input
          type="file"
          accept=".json,application/json"
          className="sr-only"
          data-testid="results-file"
          onChange={(e) => {
            void onFile(e.target.files);
            e.target.value = "";
          }}
        />
        <span className="font-medium">Choose a .json file</span>
        <span className="text-muted-foreground">{pending ? `Uploading ${name}…` : (name ?? "")}</span>
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive" data-testid="results-error">
          {error}
        </p>
      )}
      {results && (
        <ul className="divide-y divide-border rounded-md border border-border text-sm" data-testid="results-list">
          {results.map((r, i) => (
            <li key={i} className="px-3 py-2" data-testid="results-item" data-ok={r.ok ? "" : undefined}>
              <div className="flex gap-2">
                <span className={r.ok ? "text-highlight" : "text-destructive"}>{r.ok ? "✓" : "✕"}</span>
                <span className="font-mono text-xs leading-5">{r.tool}</span>
                <span className="min-w-0 flex-1 break-words">{r.summary}</span>
              </div>
              {r.details && r.details.length > 0 && (
                <ul className="mt-1 space-y-0.5 pl-6 text-xs text-muted-foreground">
                  {r.details.map((d, j) => (
                    <li key={j}>{d}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
