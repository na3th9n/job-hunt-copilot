import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { DigestToggle, Notifications, RunDailyButton, type NotificationRow } from "./today-client";
import { RunHealth, type LastRun } from "./run-health";

export const metadata = { title: "Today · Job Hunt Copilot" };

export default function TodayPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TodayContent />
    </Suspense>
  );
}

const KINDS = ["job_search", "tracking", "daily", "fetch"] as const;

async function TodayContent() {
  await getCurrentUser();
  const supabase = await createClient();
  const [{ data: notes }, { data: profile }, { data: searches }, ...lastRuns] = await Promise.all([
    supabase.from("notifications").select("id, kind, title, body, link, read_at, created_at").order("created_at", { ascending: false }).limit(50),
    supabase.from("profiles").select("notification_prefs").maybeSingle(),
    supabase.from("search_configs").select("id").eq("enabled", true).limit(1),
    ...KINDS.map((k) =>
      supabase.from("runs").select("type, status, channel, summary, created_at, finished_at").eq("type", k).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ),
  ]);
  const runs = Object.fromEntries(KINDS.map((k, i) => [k, (lastRuns[i]?.data ?? null) as LastRun | null])) as Record<(typeof KINDS)[number], LastRun | null>;
  const digestEmail = (profile?.notification_prefs as { digestEmail?: boolean } | null)?.digestEmail !== false;

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Today" subtitle="What changed since your last look, and whether your AI's daily run arrived.">
        <RunDailyButton />
      </PageHeader>
      <RunHealth runs={runs} hasSearch={(searches ?? []).length > 0} nowIso={new Date().toISOString()} />
      <Notifications initial={(notes ?? []) as NotificationRow[]} />
      <DigestToggle initial={digestEmail} />
    </div>
  );
}
