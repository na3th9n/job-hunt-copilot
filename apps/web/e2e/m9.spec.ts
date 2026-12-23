/**
 * Milestone 9: a brand-new friend onboards with zero tuning (banner → Welcome
 * → profile basics → first search → Connect your AI, including the ChatGPT /
 * Gemini steps), watches a company and asks their AI to network there, exports
 * their data, then deletes everything. Plus the admin page. Own test users,
 * made-up data; the new user is deleted and re-created on every run.
 */
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { signIn } from "./auth";
import { E2E_USERS } from "./global-setup";
import { localSupabase } from "./local-env.mjs";

const NEW = { email: "e2e-m9-new@test.local", password: "e2e-password-m9" };
const ADMIN = { email: "e2e-m9-admin@test.local", password: "e2e-password-m9a" };
const FRIEND = "e2e-m9-friend@test.local";
const local = localSupabase();
const admin = createClient(local.url, local.secretKey, { auth: { persistSession: false } });
let sql: ReturnType<typeof postgres>;
let newId = "";

async function findUser(email: string) {
  const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  return data.users.find((u) => u.email === email) ?? null;
}

async function freshUser(u: { email: string; password: string }, name: string) {
  const old = await findUser(u.email);
  if (old) await admin.auth.admin.deleteUser(old.id);
  const { data, error } = await admin.auth.admin.createUser({ email: u.email, password: u.password, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw error;
  return data.user.id;
}

const ready = (page: Page, testId: string) => expect(page.locator(`[data-testid="${testId}"][data-hydrated]`).first()).toBeVisible();

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = postgres(local.dbUrl, { max: 1 });
  newId = await freshUser(NEW, "New Friend");
  await sql`insert into public.allow_list (email) values (${NEW.email}) on conflict do nothing`;
  await freshUser(ADMIN, "E2E Admin");
  await sql`insert into public.allow_list (email, is_admin) values (${ADMIN.email}, true) on conflict (email) do update set is_admin = true`;
  await sql`delete from public.allow_list where email = ${FRIEND}`;
});

test.afterAll(async () => {
  await sql`delete from public.allow_list where email = ${FRIEND}`;
  await sql`delete from public.companies where name = 'Quillstone Robotics'`;
  await sql.end();
});

test("a new user onboards with zero tuning", async ({ page, context }) => {
  await signIn(context, NEW.email, NEW.password);
  await page.goto("/today");
  // No profile yet: the banner shows on every page.
  await page.getByTestId("setup-banner").getByRole("link", { name: /Finish setting up/ }).click();
  await expect(page).toHaveURL(/\/welcome$/);
  await ready(page, "welcome");
  await expect(page.getByTestId("setup-banner")).toHaveCount(0);

  // Step 1: tracks and locations are required.
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page.getByText("Add at least one kind of role")).toBeVisible();
  await page.getByTestId("field-school").fill("Example University");
  await page.getByTestId("field-tracks").fill("Full-stack\nBackend");
  await page.getByTestId("field-targetLocations").fill("Toronto\nRemote");
  await page.getByRole("button", { name: "Save and continue" }).click();

  // Step 2: a first search, made from those answers.
  await expect(page.getByTestId("welcome-search")).toBeVisible();
  await page.getByRole("button", { name: "Create my search" }).click();
  await expect(page.getByTestId("welcome-search-done")).toContainText("My search");

  // Step 3: connect your AI, with Claude and ChatGPT/Gemini steps.
  await page.getByTestId("welcome-connect-link").click();
  await expect(page).toHaveURL(/\/settings\/ai$/);
  await expect(page.getByTestId("desktop-config")).toBeVisible();
  await expect(page.getByTestId("other-ai-steps")).toContainText("Import page");
  await expect(page.getByTestId("setup-banner")).toHaveCount(0);

  const [profile] = await sql`select name, school, target_locations from public.profiles where user_id = ${newId}`;
  expect(profile).toMatchObject({ name: "New Friend", school: "Example University", target_locations: ["Toronto", "Remote"] });
  const tracks = await sql`select label from public.tracks where user_id = ${newId} order by rank`;
  expect(tracks.map((t) => t.label)).toEqual(["Full-stack", "Backend"]);
  const searches = await sql`select name, settings from public.search_configs where user_id = ${newId}`;
  expect(searches).toHaveLength(1);
  expect(searches[0]!.name).toBe("My search");
});

test("watch a company and ask the AI to network there", async ({ page, context }) => {
  await signIn(context, NEW.email, NEW.password);
  await page.goto("/companies");
  await ready(page, "companies");
  await page.getByLabel("Company to watch").fill("Quillstone Robotics");
  await page.getByRole("button", { name: "Watch" }).click();
  const row = page.getByTestId("company-row").filter({ hasText: "Quillstone Robotics" });
  await expect(row).toBeVisible();
  await row.getByRole("link", { name: "Quillstone Robotics" }).click();

  await expect(page.getByTestId("company-page")).toBeVisible();
  await ready(page, "company-actions");
  await expect(page.getByTestId("company-actions").getByTestId("watch-toggle")).toHaveText("Watching (stop)");
  await page.getByTestId("network-button").click();
  await expect(page.getByTestId("network-status")).toContainText("Queued");
  await expect(page.getByTestId("network-button")).toHaveText("Networking queued");

  const q = await sql`select payload from public.queue_items where user_id = ${newId} and kind = 'research_company'`;
  expect(q.map((r) => (r.payload as { company: string }).company)).toEqual(["Quillstone Robotics"]);
  await page.screenshot({ path: "test-results/m9-company.png", fullPage: true });
});

test("export my data returns only my rows, without key hashes", async ({ context, page }) => {
  await signIn(context, NEW.email, NEW.password);
  await page.goto("/settings/data");
  await ready(page, "your-data");
  const res = await page.request.get("/api/export");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-disposition"]).toContain("attachment");
  const body = await res.json();
  expect(body.user.email).toBe(NEW.email);
  expect(body.counts.profiles).toBe(1);
  expect(body.counts.search_configs).toBe(1);
  expect(body.counts.queue_items).toBe(1);
  const owners = new Set(Object.values(body.tables as Record<string, Array<{ user_id?: string }>>).flat().map((r) => r.user_id).filter(Boolean));
  expect([...owners]).toEqual([newId]);
  expect(JSON.stringify(body)).not.toContain("key_hash");
});

test("delete my data removes the account and every row", async ({ context, page }) => {
  await signIn(context, NEW.email, NEW.password);
  await page.goto("/settings/data");
  await ready(page, "your-data");
  const del = page.getByRole("button", { name: "Delete my account and data" });
  await expect(del).toBeDisabled();
  await page.getByTestId("delete-confirm").fill("delete my data");
  await del.click();
  await expect(page).toHaveURL(/\/login\?deleted=1/);
  await expect(page.getByTestId("deleted-notice")).toBeVisible();

  expect(await findUser(NEW.email)).toBeNull();
  const tables = await sql`select table_name from information_schema.columns where table_schema = 'public' and column_name = 'user_id'`;
  for (const { table_name } of tables) {
    const [r] = await sql`select count(*)::int as n from ${sql("public." + table_name)} where user_id = ${newId}`;
    expect(r!.n, table_name as string).toBe(0);
  }
});

test("admin page: only admins see it; an admin can invite a friend", async ({ browser }) => {
  // A regular user gets "not found".
  const userCtx = await browser.newContext();
  await signIn(userCtx, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  const userPage = await userCtx.newPage();
  await userPage.goto("/admin");
  await expect(userPage.getByText(/could not be found|not found/i).first()).toBeVisible();
  await expect(userPage.getByTestId("admin")).toHaveCount(0);
  await expect(userPage.getByTestId("admin-link")).toHaveCount(0);
  await userCtx.close();

  const ctx = await browser.newContext();
  await signIn(ctx, ADMIN.email, ADMIN.password);
  const page = await ctx.newPage();
  await page.goto("/today");
  await page.getByTestId("admin-link").click();
  await ready(page, "admin");
  await page.getByLabel("Email to allow").fill(FRIEND);
  await page.getByRole("button", { name: "Add to allow-list" }).click();
  await expect(page.getByTestId("admin-status")).toHaveText("Added.");
  await expect(page.getByTestId("allow-row").filter({ hasText: FRIEND })).toContainText("Not yet");
  await expect(page.getByTestId("users")).toContainText(ADMIN.email);
  const [row] = await sql`select is_admin from public.allow_list where email = ${FRIEND}`;
  expect(row?.is_admin).toBe(false);
  await ctx.close();
});
