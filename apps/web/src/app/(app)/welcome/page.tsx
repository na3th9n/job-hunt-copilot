import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { ProfileData } from "../settings/profile-form";
import { WelcomeView } from "./welcome-view";

export const metadata = { title: "Welcome · Job Hunt Copilot" };

export default function WelcomePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <WelcomeContent />
    </Suspense>
  );
}

/** Onboarding for a new user (M9): profile basics → first search → connect your AI. */
async function WelcomeContent() {
  const user = await getCurrentUser();
  const db = await createClient();
  const [{ data: p }, { data: tracks }, { data: searches }, { data: keys }] = await Promise.all([
    db.from("profiles").select("*").maybeSingle(),
    db.from("tracks").select("label").order("rank"),
    db.from("search_configs").select("id, name").order("created_at"),
    db.from("import_keys").select("id").is("revoked_at", null).limit(1),
  ]);
  // The whole profile goes back to saveProfile, so fields this page doesn't show are kept.
  const profile: ProfileData = {
    name: p?.name ?? user.name ?? null,
    school: p?.school ?? null,
    gradDate: p?.grad_date ?? null,
    visaNotes: p?.visa_notes ?? null,
    tracks: (tracks ?? []).map((t) => t.label as string),
    strengths: p?.strengths ?? [],
    stack: p?.stack ?? [],
    proofPoints: p?.proof_points ?? [],
    targetLocations: p?.target_locations ?? [],
    excludedIndustries: p?.excluded_industries ?? [],
    excludedCompanies: p?.excluded_companies ?? [],
    minComp: p?.min_comp ?? null,
    startDateConstraints: p?.start_date_constraints ?? null,
    outreachStyle: p?.outreach_strategy?.style ?? null,
  };
  return (
    <WelcomeView
      profile={profile}
      hasProfile={Boolean(p)}
      searches={(searches ?? []).map((s) => ({ id: s.id as string, name: s.name as string }))}
      hasKey={Boolean(keys?.length)}
    />
  );
}
