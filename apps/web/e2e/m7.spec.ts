/**
 * Milestone 7: the Today page (notifications, mark read, run health, digest
 * toggle) and the Runs page listing a run sent through the import link.
 * Uses its own made-up user so it doesn't collide with other specs.
 */
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { signIn } from "./auth";
import { localSupabase } from "./local-env.mjs";

const USER = { email: "e2e-m7-daily@test.local", password: "e2e-password-123" };
const ready = (page: Page, testId: string) => expect(page.locator(`[data-testid="${testId}"][data-hydrated]`)).toBeVisible();

let userId = "";
let key = "";

function admin() {
  const local = localSupabase();
  return createClient(local.url, local.secretKey, { auth: { persistSession: false } });
}

async function resetData() {
  const db = admin();
  for (const t of ["notifications", "leads", "runs", "search_configs", "profiles", "import_keys"]) await db.from(t).delete().eq("user_id", userId);
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const local = localSupabase();
  const db = admin();
  const { data: created, error } = await db.auth.admin.createUser({ email: USER.email, password: USER.password, email_confirm: true });
  if (error && !/already/i.test(error.message)) throw error;
  userId = created?.user?.id ?? (await db.auth.admin.listUsers()).data.users.find((u) => u.email === USER.email)!.id;
  await db.from("allow_list").upsert({ email: USER.email });
  await resetData();

  const asUser = createClient(local.url, local.publishableKey, { auth: { persistSession: false } });
  const { error: signInError } = await asUser.auth.signInWithPassword(USER);
  if (signInError) throw signInError;
  const { data: k, error: keyError } = await asUser.rpc("create_import_key", { p_name: "e2e m7" });
  if (keyError) throw keyError;
  key = k as string;
});

test.afterAll(resetData);

test("/ opens the Today page", async ({ page, context }) => {
  await signIn(context, USER.email, USER.password);
  await page.goto("/");
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
});

test("Today shows notifications newest first; mark one read, then mark all read", async ({ page, context }) => {
  const db = admin();
  await db.from("notifications").insert([
    { user_id: userId, kind: "status_change", title: "Older: Initech moved to interview", link: "/applications", created_at: "2026-12-01T10:00:00Z" },
    { user_id: userId, kind: "new_leads", title: "3 new top-priority leads", body: "Acme: Software Engineer (Toronto)", link: "/leads", created_at: "2026-12-02T10:00:00Z" },
  ]);
  await signIn(context, USER.email, USER.password);
  await page.goto("/today");
  await ready(page, "notifications");
  const items = page.getByTestId("notification");
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText("3 new top-priority leads");
  await expect(items.first()).toContainText("Acme: Software Engineer (Toronto)");
  await expect(page.getByTestId("unread-count")).toHaveText("(2 unread)");

  await items.first().getByRole("button", { name: "Mark read" }).click();
  await expect(items.first()).toHaveAttribute("data-read", "true");
  await expect(page.getByTestId("unread-count")).toHaveText("(1 unread)");

  await page.getByRole("button", { name: "Mark all read" }).click();
  await expect(page.getByTestId("unread-count")).toHaveCount(0);
  await page.reload();
  await ready(page, "notifications");
  await expect(page.locator('[data-testid="notification"][data-read="false"]')).toHaveCount(0);
});

test("run health warns when no run arrived, and the digest toggle sticks", async ({ page, context }) => {
  await admin().from("search_configs").insert({ user_id: userId, name: "e2e search" });
  await signIn(context, USER.email, USER.password);
  await page.goto("/today");
  await expect(page.getByTestId("run-health")).toHaveAttribute("data-state", "warn");

  await ready(page, "digest-toggle");
  const box = page.getByTestId("digest-toggle").getByRole("checkbox");
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(box).not.toBeChecked();
  await expect.poll(async () => (await admin().from("profiles").select("notification_prefs").eq("user_id", userId).single()).data?.notification_prefs?.digestEmail).toBe(false);
  await page.reload();
  await ready(page, "digest-toggle");
  await expect(page.getByTestId("digest-toggle").getByRole("checkbox")).not.toBeChecked();
});

test("a run sent through the import link shows on Runs and clears the warning on Today", async ({ page, context, request }) => {
  const res = await request.post("/api/import", {
    headers: { Authorization: `Bearer ${key}` },
    data: {
      calls: [
        { tool: "start_run", input: { kind: "daily" } },
        { tool: "log_progress", input: { runId: "$run", step: "Part A: tracking", status: "done" } },
        { tool: "finish_run", input: { runId: "$run", summary: "E2E daily run: nothing new today." } },
      ],
    },
  });
  expect(res.status()).toBe(200);

  await signIn(context, USER.email, USER.password);
  await page.goto("/runs");
  const run = page.getByTestId("runs-list").locator("li").filter({ hasText: "E2E daily run: nothing new today." });
  await expect(run).toBeVisible();
  await expect(run).toContainText("Daily run");
  await expect(run.getByTestId("run-channel")).toHaveText("via import link");
  await expect(run).toContainText("Part A: tracking");

  await page.goto("/today");
  await expect(page.getByTestId("run-health")).toHaveAttribute("data-state", "ok");
  await expect(page.getByTestId("health-daily")).toContainText("E2E daily run");
});

test("Run my daily jobs now adds the no-run warning for this user only, without email", async ({ page, context }) => {
  const db = admin();
  await db.from("runs").delete().eq("user_id", userId);
  await db.from("notifications").delete().eq("user_id", userId);
  await signIn(context, USER.email, USER.password);
  await page.goto("/today");
  await ready(page, "run-daily");
  await page.getByRole("button", { name: "Run my daily jobs now" }).click();
  await expect(page.getByTestId("run-daily").getByRole("status")).toContainText("Done.");
  await page.reload();
  await ready(page, "notifications");
  await expect(page.getByTestId("notification").filter({ hasText: "No run arrived from your AI" })).toHaveCount(1);
  const { data } = await db.from("notifications").select("emailed_at").eq("user_id", userId).eq("kind", "no_run");
  expect(data?.[0]?.emailed_at).toBeNull();
});

test("shadow mode page loads with the comparison sections", async ({ page, context }) => {
  await signIn(context, USER.email, USER.password);
  await page.goto("/runs/shadow?from=2026-12-01&to=2026-12-14");
  await expect(page.getByRole("heading", { level: 1, name: "Shadow mode" })).toBeVisible();
  await expect(page.getByTestId("shadow-both-count").first()).toHaveText("0");
  await ready(page, "sheet-compare");
});
