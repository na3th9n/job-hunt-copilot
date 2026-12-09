import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { localSupabase } from "./local-env.mjs";

export const E2E_USERS = {
  allowed: { email: "e2e-allowed@test.local", password: "e2e-password-123" },
  outsider: { email: "e2e-outsider@test.local", password: "e2e-password-123" },
};

/** Creates the test users in the LOCAL Supabase, and allow-lists one of them. */
export default async function globalSetup() {
  const local = localSupabase();
  const admin = createClient(local.url, local.secretKey, { auth: { persistSession: false } });
  for (const u of Object.values(E2E_USERS)) {
    const { error } = await admin.auth.admin.createUser({
      email: u.email,
      password: u.password,
      email_confirm: true,
      user_metadata: { full_name: u.email.startsWith("e2e-allowed") ? "E2E Allowed User" : "E2E Outsider" },
    });
    if (error && !/already/i.test(error.message)) throw error;
  }
  const sql = postgres(local.dbUrl, { max: 1 });
  await sql`insert into public.allow_list (email) values (${E2E_USERS.allowed.email}) on conflict do nothing`;
  await sql.end();
}
