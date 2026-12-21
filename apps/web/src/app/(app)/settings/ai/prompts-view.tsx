"use client";
import { CopyButton } from "./copy-button";
import { Section } from "../fields";

export type BuiltPrompt = { id: string; title: string; summary: string; text: string };

/** Every prompt the app offers (PROMPTS), built from your profile and searches, each with a Copy button. */
export function PromptsView({ prompts, version }: { prompts: BuiltPrompt[]; version: string }) {
  return (
    <Section title="Prompts">
      <p className="text-sm text-muted-foreground">
        Paste one into your AI (or into a scheduled task). They’re filled in from your profile and searches, so copy them again after you change
        those. Prompt version <span className="font-mono text-xs" data-testid="prompt-version">{version}</span>.
      </p>
      {prompts.length === 0 ? (
        <p className="text-sm text-muted-foreground">No prompts yet.</p>
      ) : (
        <ul className="divide-y divide-border" data-testid="prompt-list">
          {prompts.map((p) => (
            <li key={p.id} className="py-3" data-testid="prompt" data-prompt-id={p.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium">{p.title}</div>
                  <p className="text-xs text-muted-foreground">{p.summary}</p>
                </div>
                <CopyButton text={p.text} label="Copy prompt" testId={`copy-prompt-${p.id}`} />
              </div>
              <details className="mt-2">
                <summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">Show the prompt ({p.text.length.toLocaleString("en-US")} characters)</summary>
                <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-muted/40 p-3 font-mono text-xs leading-relaxed" data-testid="prompt-text">
                  {p.text}
                </pre>
              </details>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
