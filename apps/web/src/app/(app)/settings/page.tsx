import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ProfileForm, type ProfileData } from "./profile-form";

export const metadata = { title: "Settings · Job Hunt Copilot" };

export default function SettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProfileContent />
    </Suspense>
  );
}

async function ProfileContent() {
  const user = await getCurrentUser();
  const db = await createClient();
  const [{ data: p }, { data: tracks }] = await Promise.all([db.from("profiles").select("*").maybeSingle(), db.from("tracks").select("label").order("rank")]);
  const data: ProfileData = {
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
  return <ProfileForm initial={data} />;
}
