"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import { newSearch, saveProfile } from "../settings/actions";
import { Field, LinesField, inputCls, toLines } from "../settings/fields";
import type { ProfileData } from "../settings/profile-form";
import { useServerDraft } from "@/lib/use-server-state";

const nul = (s: string) => (s.trim() === "" ? null : s.trim());

type Step = 1 | 2 | 3;

/** Three short steps. Everything here can be changed later in Settings. */
export function WelcomeView({
  profile,
  hasProfile,
  searches,
  hasKey,
}: {
  profile: ProfileData;
  hasProfile: boolean;
  searches: Array<{ id: string; name: string }>;
  hasKey: boolean;
}) {
  const hydrated = useHydrated();
  const router = useRouter();
  const [step, setStep] = useState<Step>(!hasProfile ? 1 : searches.length === 0 ? 2 : 3);
  const [f, setF, savedF] = useServerDraft({
    name: profile.name ?? "",
    school: profile.school ?? "",
    gradDate: profile.gradDate ?? "",
    visaNotes: profile.visaNotes ?? "",
    tracks: profile.tracks.join("\n"),
    targetLocations: profile.targetLocations.join("\n"),
  });
  const [searchName, setSearchName] = useState("My search");
  const [madeSearch, setMadeSearch] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  function saveBasics() {
    setError(null);
    if (!toLines(f.tracks).length) return setError("Add at least one kind of role you want (for example “Full-stack”).");
    if (!toLines(f.targetLocations).length) return setError("Add at least one location (for example “Toronto” or “Remote”).");
    start(async () => {
      const res = await saveProfile({
        ...profile,
        name: nul(f.name),
        school: nul(f.school),
        gradDate: nul(f.gradDate),
        visaNotes: nul(f.visaNotes),
        tracks: toLines(f.tracks),
        targetLocations: toLines(f.targetLocations),
      });
      if (res.error) setError(res.error);
      else {
        savedF(f);
        setStep(searches.length ? 3 : 2);
        router.refresh();
      }
    });
  }

  function createSearch() {
    setError(null);
    start(async () => {
      const res = await newSearch(searchName);
      if (res.error) setError(res.error);
      else {
        setMadeSearch(searchName.trim());
        setStep(3);
        router.refresh();
      }
    });
  }

  const stepCls = (n: Step) => `flex items-center gap-2 ${step === n ? "font-medium text-foreground" : "text-muted-foreground"}`;

  return (
    <div className="max-w-2xl" data-testid="welcome" data-hydrated={hydrated ? "" : undefined}>
      <PageHeader title="Welcome to Job Hunt Copilot" subtitle="Three quick steps. You can change all of this later in Settings." />
      <ol className="mb-6 flex gap-6 text-sm" data-testid="welcome-steps">
        <li className={stepCls(1)}>1. About you</li>
        <li className={stepCls(2)}>2. Your first search</li>
        <li className={stepCls(3)}>3. Connect your AI</li>
      </ol>

      {step === 1 && (
        <form
          className="space-y-4 rounded-md border border-border p-4"
          data-testid="welcome-profile"
          onSubmit={(e) => {
            e.preventDefault();
            saveBasics();
          }}
        >
          <div className="grid grid-cols-2 gap-4">
            <Field label="Name">
              <input className={inputCls} value={f.name} onChange={(e) => set("name")(e.target.value)} data-testid="field-name" />
            </Field>
            <Field label="School">
              <input className={inputCls} value={f.school} onChange={(e) => set("school")(e.target.value)} data-testid="field-school" />
            </Field>
            <Field label="Graduation date">
              <input type="date" className={inputCls} value={f.gradDate} onChange={(e) => set("gradDate")(e.target.value)} data-testid="field-gradDate" />
            </Field>
            <Field label="Work authorization" hint='For example "Canadian citizen, TN-eligible".'>
              <input className={inputCls} value={f.visaNotes} onChange={(e) => set("visaNotes")(e.target.value)} data-testid="field-visaNotes" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <LinesField name="tracks" label="Roles you want (best first)" hint="One per line, e.g. Full-stack, Backend." value={f.tracks} onChange={set("tracks")} />
            <LinesField name="targetLocations" label="Locations (best first)" hint="One per line, e.g. Toronto, New York, Remote." value={f.targetLocations} onChange={set("targetLocations")} />
          </div>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save and continue"}
          </Button>
        </form>
      )}

      {step === 2 && (
        <form
          className="space-y-4 rounded-md border border-border p-4"
          data-testid="welcome-search"
          onSubmit={(e) => {
            e.preventDefault();
            createSearch();
          }}
        >
          <p className="text-sm text-muted-foreground">
            A search tells your AI what to look for. This one starts from your roles and locations, skips senior roles and defense companies, and looks at the usual
            sources. You can fine-tune it later.
          </p>
          <Field label="Search name">
            <input className={inputCls} value={searchName} onChange={(e) => setSearchName(e.target.value)} data-testid="search-name" />
          </Field>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={pending}>
              {pending ? "Creating…" : "Create my search"}
            </Button>
            <button type="button" className="text-sm text-muted-foreground hover:underline" onClick={() => setStep(1)}>
              Back
            </button>
          </div>
        </form>
      )}

      {step === 3 && (
        <div className="space-y-4 rounded-md border border-border p-4" data-testid="welcome-connect">
          {madeSearch ? (
            <p className="text-sm" data-testid="welcome-search-done">
              Created your search “{madeSearch}”.
            </p>
          ) : (
            searches.length > 0 && <p className="text-sm text-muted-foreground">You have {searches.length === 1 ? "a search" : `${searches.length} searches`} set up.</p>
          )}
          <p className="text-sm">
            The app doesn&apos;t run an AI itself: your own AI (Claude, ChatGPT or another) does the searching and reading with the app&apos;s prompts, and sends the results
            back here. It only ever drafts: nothing is sent or applied for you.
          </p>
          <p className="text-sm text-muted-foreground">
            {hasKey ? "You already have an import key. " : ""}Create an import key, connect your AI, and copy the Job search prompt into it.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild>
              <Link href="/settings/ai" data-testid="welcome-connect-link">
                Connect your AI
              </Link>
            </Button>
            <Link href="/settings" className="text-sm text-muted-foreground hover:underline">
              Fill in the rest of your profile
            </Link>
            <Link href="/today" className="text-sm text-muted-foreground hover:underline">
              Skip for now
            </Link>
          </div>
          <button type="button" className="text-sm text-muted-foreground hover:underline" onClick={() => setStep(1)}>
            Edit the basics again
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
