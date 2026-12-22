/**
 * Building blocks every prompt shares (D16). The app builds prompts from the
 * user's profile and settings; the user's own AI runs them. Every prompt says:
 * draft only, never send, never apply, facts with sources, never guess names.
 */
import type { SearchSettings } from "@jhc/shared";

export type PromptProfile = {
  name: string | null;
  school: string | null;
  gradDate: string | null;
  workAuthorization: string | null;
  tracks: string[];
  strengths: string[];
  stack: string[];
  proofPoints: Array<{ name: string; oneLiner: string; whenToUse?: string }>;
  targetLocations: string[];
  excludedIndustries: string[];
  excludedCompanies: string[];
  minComp: number | null;
  outreachStyle: string | null;
  /** The user's TN-reminder setting (profiles.outreach_strategy.tnReminder); unset = decided from workAuthorization. */
  tnReminder?: boolean;
};

export type PromptContext = {
  /** Base URL of the app, e.g. https://job-hunt-copilot-theta.vercel.app */
  appUrl: string;
  profile: PromptProfile | null;
  searches: Array<{ id: string; name: string; settings: SearchSettings }>;
  /** Today, YYYY-MM-DD, in the user's time zone if known. */
  today: string;
};

export type PromptDef = {
  id: string;
  title: string;
  /** One line shown in the app under the title. */
  summary: string;
  build: (ctx: PromptContext) => string;
};

/** Bump when any prompt's wording changes, so results can be traced to a prompt version. */
export const PROMPT_VERSION = "2026-12-21.1";

export const HARD_RULES = `## Hard rules (never break these)

- **Draft only.** Never send an email, LinkedIn message or any other message. Never apply to a job, submit a form, or click Send, Apply, Submit, Post or Connect. If a tool you have could send something, don't use it for that. The user reviews and sends everything themselves.
- **Facts with sources.** Notes may contain only facts you found in a source, with its link. If you didn't find it, leave it out.
- **Never guess people's names.** Only use a person's name if a public page you read shows it, and save that page's link.
- **Email privacy.** Never send email bodies to the app. Send only the message id and a one-line summary of at most 300 characters.
- **No logged-in automation** of LinkedIn or other sites beyond reading what the user's own browser shows. Never ask for or store passwords.`;

export function connectionSection(appUrl: string) {
  return `## How to send results to Job Hunt Copilot

Use the **Job Hunt Copilot** connector's tools (the user connected it with their import key). If you don't have the connector:

- **Import link:** POST JSON to \`${appUrl}/api/import\` with the header \`Authorization: Bearer <import key>\` and the body \`{ "calls": [ { "tool": "<tool name>", "input": { ... } } ] }\`. GET the same address to list every tool and its input format.
- **File:** write the same \`{ "calls": [...] }\` JSON to a file and tell the user to upload it on the app's Import page.

In a batch, write \`"$run"\` wherever a runId is needed after a \`start_run\` call; the app fills it in.

Every tool checks its input and returns a clear error if something is wrong. Fix it and call again.`;
}

export function profileSection(p: PromptProfile | null) {
  if (!p) return "## About the user\n\nNo profile yet. Call `get_profile`; if it's still empty, stop and ask the user to fill in Settings → Profile.";
  const list = (xs: string[]) => (xs.length ? xs.join(", ") : "none");
  return `## About the user

- ${p.name ?? "The user"}${p.school ? `, ${p.school}` : ""}${p.gradDate ? `, graduating ${p.gradDate}` : ""}.
- Work authorization: ${p.workAuthorization ?? "not given"}.
- Tracks (best first): ${list(p.tracks)}.
- Locations (best first): ${list(p.targetLocations)}.
- Strengths: ${list(p.strengths)}. Stack: ${list(p.stack)}.
- Never: industries ${list(p.excludedIndustries)}; companies ${list(p.excludedCompanies)}.${p.minComp ? `\n- Minimum pay: ${p.minComp} a year.` : ""}`;
}

export function joinSections(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join("\n\n") + "\n";
}
