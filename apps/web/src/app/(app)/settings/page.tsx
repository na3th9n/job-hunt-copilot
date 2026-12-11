import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";

export const metadata = { title: "Settings · Job Hunt Copilot" };

type Profile = {
  name: string | null;
  school: string | null;
  grad_date: string | null;
  visa_notes: string | null;
  strengths: string[];
  stack: string[];
  proof_points: Array<{ name: string; oneLiner: string; whenToUse: string }>;
  target_locations: string[];
  excluded_industries: string[];
  excluded_companies: string[];
  outreach_strategy: { style?: string };
};

export default function SettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SettingsPageContent />
    </Suspense>
  );
}

async function SettingsPageContent() {
  await getCurrentUser();
  const db = await createClient();
  const [{ data: profile }, { data: tracks }] = await Promise.all([
    db.from("profiles").select("*").maybeSingle<Profile>(),
    db.from("tracks").select("label, rank").order("rank"),
  ]);

  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" subtitle="Your profile. Editing it arrives in Milestone 3, along with your API key and search settings." />
      {!profile ? (
        <p className="text-muted-foreground" data-testid="no-profile">
          No profile yet.
        </p>
      ) : (
        <section className="overflow-hidden rounded-md border border-border" data-testid="profile">
          <h2 className="border-b border-border px-4 py-3 text-base font-semibold">{profile.name ?? "Profile"}</h2>
          <dl className="grid grid-cols-[170px_1fr] text-sm">
            <Row label="School">{profile.school}</Row>
            <Row label="Graduates">
              {profile.grad_date &&
                new Date(`${profile.grad_date}T12:00:00Z`).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" })}
            </Row>
            <Row label="Work authorization">{profile.visa_notes}</Row>
            <Row label="Tracks (ranked)">
              <List items={(tracks ?? []).map((t) => t.label as string)} ordered />
            </Row>
            <Row label="Strengths">{profile.strengths.join(" · ")}</Row>
            <Row label="Stack">{profile.stack.join(" · ")}</Row>
            <Row label="Proof points">
              <ul className="space-y-2">
                {profile.proof_points.map((p) => (
                  <li key={p.name}>
                    <span className="font-bold">{p.name}</span>: {p.oneLiner}
                    <div className="text-muted-foreground">Use for: {p.whenToUse}</div>
                  </li>
                ))}
              </ul>
            </Row>
            <Row label="Locations (ranked)">
              <List items={profile.target_locations} ordered />
            </Row>
            <Row label="Excluded industries">{profile.excluded_industries.join(" · ")}</Row>
            <Row label="Excluded companies">{profile.excluded_companies.join(" · ")}</Row>
            <Row label="Outreach style">{profile.outreach_strategy?.style}</Row>
          </dl>
        </section>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="border-b border-border px-4 py-2.5 text-muted-foreground">{label}</dt>
      <dd className="border-b border-border px-4 py-2.5 leading-relaxed">{children || <span className="text-muted-foreground">–</span>}</dd>
    </>
  );
}

function List({ items, ordered }: { items: string[]; ordered?: boolean }) {
  if (!items.length) return null;
  const Tag = ordered ? "ol" : "ul";
  return (
    <Tag className={ordered ? "list-inside list-decimal" : ""}>
      {items.map((i) => (
        <li key={i}>{i}</li>
      ))}
    </Tag>
  );
}
