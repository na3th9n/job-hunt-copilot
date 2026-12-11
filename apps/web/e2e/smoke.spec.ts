import { expect, test } from "@playwright/test";
import { signIn } from "./auth";
import { createClient } from "@supabase/supabase-js";
import { E2E_USERS } from "./global-setup";
import { localSupabase } from "./local-env.mjs";

test("signed-out visitors are sent to sign-in", async ({ page }) => {
  await page.goto("/runs");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
});

test("an allow-listed user sees the app shell and every page loads", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/");
  await expect(page).toHaveURL(/\/leads$/);
  await expect(page.getByTestId("user-name")).toHaveText("E2E Allowed User");
  for (const name of ["Leads", "Applications", "Outreach", "Runs", "Settings"]) {
    await page.getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  }
});

test("the Runs page connects to live updates", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/runs");
  await expect(page.getByTestId("live-status")).toHaveText("● Live", { timeout: 15_000 });
});

test("a signed-in user who isn't on the allow-list is refused", async ({ page, context }) => {
  await signIn(context, E2E_USERS.outsider.email, E2E_USERS.outsider.password);
  await page.goto("/leads");
  await expect(page).toHaveURL(/\/not-invited$/);
  await expect(page.getByRole("heading", { name: /not invited/i })).toBeVisible();
});

test("sign out returns to the sign-in page", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/leads");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/leads");
  await expect(page).toHaveURL(/\/login$/);
});

test("a run's progress appears live, without a refresh", async ({ page, context }) => {
  // Act as the background job: write a run row and then update it, straight in the database.
  const local = localSupabase();
  const admin = createClient(local.url, local.secretKey, { auth: { persistSession: false } });
  const { data: users } = await admin.auth.admin.listUsers();
  const userId = users.users.find((u) => u.email === E2E_USERS.allowed.email)!.id;
  await admin.from("runs").delete().eq("user_id", userId);

  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/runs");
  await expect(page.getByTestId("live-status")).toHaveText("● Live", { timeout: 15_000 });

  const summary = `Live check ${Date.now()}`;
  const { data: run, error } = await admin
    .from("runs")
    .insert({ user_id: userId, type: "test", status: "running", steps: [{ name: "Start", status: "running", at: null }] })
    .select("id")
    .single();
  expect(error).toBeNull();
  await expect(page.getByTestId("run-status")).toHaveText("running", { timeout: 10_000 });

  await admin.from("runs").update({ status: "succeeded", summary }).eq("id", run!.id);
  await expect(page.getByText(summary)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("run-status")).toHaveText("succeeded");

  await admin.from("runs").delete().eq("id", run!.id);
});

test.describe("in another time zone", () => {
  test.use({ timezoneId: "America/Los_Angeles" });

  test("run times show in the viewer's time zone after a refresh", async ({ page, context }) => {
    const local = localSupabase();
    const admin = createClient(local.url, local.secretKey, { auth: { persistSession: false } });
    const { data: users } = await admin.auth.admin.listUsers();
    const userId = users.users.find((u) => u.email === E2E_USERS.allowed.email)!.id;
    await admin.from("runs").delete().eq("user_id", userId);
    const createdAt = "2026-06-15T18:30:00.000Z"; // 11:30 AM in Los Angeles, 6:30 PM UTC
    await admin.from("runs").insert({ user_id: userId, type: "test", status: "succeeded", created_at: createdAt });

    await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
    await page.goto("/runs");
    const expected = await page.evaluate((iso) => new Date(iso).toLocaleString(), createdAt);
    expect(expected).toContain("11:30");
    await expect(page.getByTestId("run-time")).toHaveText(expected);
    await admin.from("runs").delete().eq("user_id", userId);
  });
});
