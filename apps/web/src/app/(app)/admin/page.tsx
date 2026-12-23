import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { PageSkeleton } from "@/components/page-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { AdminView, type AllowRow, type UserRow } from "./admin-view";

export const metadata = { title: "Admin · Job Hunt Copilot" };

export default function AdminPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminContent />
    </Suspense>
  );
}

/**
 * Admins only. Everyone else gets a plain "not found", so the page doesn't even
 * admit it exists. The admin client bypasses RLS, so it is only created after
 * the admin check, and it only reads emails, dates and row COUNTS: never the
 * contents of anyone's leads, applications or notes.
 */
async function AdminContent() {
  const me = await getCurrentUser();
  if (!me.isAdmin) notFound();
  const admin = createAdminClient();

  const [{ data: allow }, { data: authUsers }] = await Promise.all([
    admin.from("allow_list").select("email, is_admin, note, created_at").order("created_at"),
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
  ]);
  const allowed = new Set((allow ?? []).map((a) => a.email as string));

  const count = async (table: string, userId: string) => {
    const { count: n } = await admin.from(table).select("*", { count: "exact", head: true }).eq("user_id", userId);
    return n ?? 0;
  };
  const users: UserRow[] = await Promise.all(
    (authUsers?.users ?? []).map(async (u) => {
      const [leads, applications, lastRun] = await Promise.all([
        count("leads", u.id),
        count("applications", u.id),
        admin.from("runs").select("created_at").eq("user_id", u.id).order("created_at", { ascending: false }).limit(1),
      ]);
      const email = (u.email ?? "").toLowerCase();
      return {
        email,
        joinedAt: u.created_at,
        lastSignInAt: u.last_sign_in_at ?? null,
        lastRunAt: (lastRun.data?.[0]?.created_at as string | undefined) ?? null,
        leads,
        applications,
        allowed: allowed.has(email),
      };
    }),
  );
  users.sort((a, b) => (b.lastSignInAt ?? "").localeCompare(a.lastSignInAt ?? ""));

  return (
    <>
      <PageHeader title="Admin" subtitle="Who can sign in, and who has. Counts only: you never see anyone's leads, applications or notes here." />
      <AdminView me={me.email.toLowerCase()} allowList={(allow ?? []) as AllowRow[]} users={users} />
    </>
  );
}
