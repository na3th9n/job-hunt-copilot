import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { KeysView, type ImportKey } from "./keys-view";

export const metadata = { title: "Connect your AI · Job Hunt Copilot" };

export default function ConnectAiPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <KeysContent />
    </Suspense>
  );
}

async function KeysContent() {
  await getCurrentUser();
  const db = await createClient();
  // Only safe columns: the key's hash can't be read from here (column grants).
  const { data } = await db.from("import_keys").select("id, name, prefix, created_at, last_used_at, revoked_at").order("created_at", { ascending: false });
  return <KeysView keys={(data ?? []) as ImportKey[]} />;
}
