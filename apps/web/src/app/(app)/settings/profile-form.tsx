"use client";
import { useActions } from "@/components/app-env";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";
import { Field, LinesField, Section, inputCls, toLines } from "./fields";
import { useServerDraft } from "@/lib/use-server-state";

type ProofPoint = { name: string; oneLiner: string; whenToUse: string };
export type ProfileData = {
  name: string | null;
  school: string | null;
  gradDate: string | null;
  visaNotes: string | null;
  tracks: string[];
  strengths: string[];
  stack: string[];
  proofPoints: ProofPoint[];
  targetLocations: string[];
  excludedIndustries: string[];
  excludedCompanies: string[];
  minComp: number | null;
  startDateConstraints: string | null;
  outreachStyle: string | null;
};

const nul = (s: string) => (s.trim() === "" ? null : s.trim());

export function ProfileForm({ initial }: { initial: ProfileData }) {
  const { saveProfile } = useActions();
  const hydrated = useHydrated();
  const [f, setF, savedF] = useServerDraft({
    name: initial.name ?? "",
    school: initial.school ?? "",
    gradDate: initial.gradDate ?? "",
    visaNotes: initial.visaNotes ?? "",
    tracks: initial.tracks.join("\n"),
    strengths: initial.strengths.join("\n"),
    stack: initial.stack.join("\n"),
    targetLocations: initial.targetLocations.join("\n"),
    excludedIndustries: initial.excludedIndustries.join("\n"),
    excludedCompanies: initial.excludedCompanies.join("\n"),
    minComp: initial.minComp?.toString() ?? "",
    startDateConstraints: initial.startDateConstraints ?? "",
    outreachStyle: initial.outreachStyle ?? "",
  });
  const [proofs, setProofs, savedProofs] = useServerDraft<ProofPoint[]>(initial.proofPoints);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  function save() {
    setMsg(null);
    start(async () => {
      const res = await saveProfile({
        name: nul(f.name),
        school: nul(f.school),
        gradDate: nul(f.gradDate),
        visaNotes: nul(f.visaNotes),
        tracks: toLines(f.tracks),
        strengths: toLines(f.strengths),
        stack: toLines(f.stack),
        proofPoints: proofs
          .map((p) => ({ name: p.name.trim(), oneLiner: p.oneLiner.trim(), whenToUse: p.whenToUse.trim() }))
          .filter((p) => p.name || p.oneLiner),
        targetLocations: toLines(f.targetLocations),
        excludedIndustries: toLines(f.excludedIndustries),
        excludedCompanies: toLines(f.excludedCompanies),
        minComp: f.minComp.trim() === "" ? null : Number(f.minComp.replace(/[,$\s]/g, "")),
        startDateConstraints: nul(f.startDateConstraints),
        outreachStyle: nul(f.outreachStyle),
      });
      if (!res.error) {
        savedF(f);
        savedProofs(proofs);
      }
      setMsg(res.error ? { ok: false, text: res.error } : { ok: true, text: "Saved." });
    });
  }

  return (
    <form
      className="space-y-5"
      data-testid="profile-form"
      data-hydrated={hydrated ? "" : undefined}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Section title="About you">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Name">
            <input className={inputCls} value={f.name} onChange={(e) => set("name")(e.target.value)} />
          </Field>
          <Field label="School">
            <input className={inputCls} value={f.school} onChange={(e) => set("school")(e.target.value)} />
          </Field>
          <Field label="Graduation date">
            <input type="date" className={inputCls} value={f.gradDate} onChange={(e) => set("gradDate")(e.target.value)} />
          </Field>
          <Field label="Minimum pay (per year)" hint="Leave empty for no minimum.">
            <input inputMode="numeric" className={inputCls} value={f.minComp} onChange={(e) => set("minComp")(e.target.value)} />
          </Field>
        </div>
        <Field label="Work authorization" hint='For example "Canadian citizen, TN-eligible for the US".'>
          <input className={inputCls} value={f.visaNotes} onChange={(e) => set("visaNotes")(e.target.value)} />
        </Field>
        <Field label="Start date">
          <input className={inputCls} value={f.startDateConstraints} onChange={(e) => set("startDateConstraints")(e.target.value)} />
        </Field>
      </Section>

      <Section title="What you're looking for">
        <LinesField name="tracks" label="Role tracks (ranked)" hint="One per line, best first." value={f.tracks} onChange={set("tracks")} />
        <LinesField name="targetLocations" label="Locations (ranked)" hint="One per line, best first." value={f.targetLocations} onChange={set("targetLocations")} />
        <div className="grid grid-cols-2 gap-4">
          <LinesField name="excludedIndustries" label="Excluded industries" value={f.excludedIndustries} onChange={set("excludedIndustries")} />
          <LinesField name="excludedCompanies" label="Excluded companies" value={f.excludedCompanies} onChange={set("excludedCompanies")} />
        </div>
      </Section>

      <Section title="Strengths">
        <div className="grid grid-cols-2 gap-4">
          <LinesField name="strengths" label="Strengths" value={f.strengths} onChange={set("strengths")} rows={6} />
          <LinesField name="stack" label="Stack" value={f.stack} onChange={set("stack")} rows={6} />
        </div>
      </Section>

      <Section title="Proof points">
        <div className="space-y-3" data-testid="proof-points">
          {proofs.map((p, i) => (
            <div key={i} className="space-y-2 rounded-md border border-border p-3" data-testid="proof-point">
              <div className="flex gap-2">
                <input aria-label="Proof point name" placeholder="Name" className={inputCls} value={p.name} onChange={(e) => setProofs((ps) => ps.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <Button type="button" variant="outline" size="sm" onClick={() => setProofs((ps) => ps.filter((_, j) => j !== i))}>
                  Remove
                </Button>
              </div>
              <input aria-label="One-liner" placeholder="One line on what you built" className={inputCls} value={p.oneLiner} onChange={(e) => setProofs((ps) => ps.map((x, j) => (j === i ? { ...x, oneLiner: e.target.value } : x)))} />
              <input aria-label="When to use" placeholder="When to mention it" className={inputCls} value={p.whenToUse} onChange={(e) => setProofs((ps) => ps.map((x, j) => (j === i ? { ...x, whenToUse: e.target.value } : x)))} />
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => setProofs((ps) => [...ps, { name: "", oneLiner: "", whenToUse: "" }])}>
            Add proof point
          </Button>
        </div>
      </Section>

      <Section title="Outreach">
        <Field label="Your outreach style" hint="How your AI should write notes and emails for you.">
          <textarea className={inputCls} rows={3} value={f.outreachStyle} onChange={(e) => set("outreachStyle")(e.target.value)} />
        </Field>
      </Section>

      <div className="sticky bottom-0 flex items-center gap-3 border-t border-border bg-background py-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save profile"}
        </Button>
        {msg && (
          <span role="status" className={`text-sm ${msg.ok ? "text-muted-foreground" : "text-destructive"}`}>
            {msg.text}
          </span>
        )}
      </div>
    </form>
  );
}
