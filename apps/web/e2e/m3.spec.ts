/**
 * Milestone 3: edit the profile, search settings with copy + restore, and
 * import keys (shown once, revocable).
 */
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { signIn } from "./auth";
import { E2E_USERS } from "./global-setup";
import { localSupabase } from "./local-env.mjs";

async function resetData() {
  const local = localSupabase();
  const admin = createClient(local.url, local.secretKey, { auth: { persistSession: false } });
  const { data } = await admin.auth.admin.listUsers();
  const userId = data.users.find((u) => u.email === E2E_USERS.allowed.email)!.id;
  for (const t of ["search_configs", "import_keys", "tracks", "profiles"]) await admin.from(t).delete().eq("user_id", userId);
}

const ready = (page: Page, testId: string) => expect(page.locator(`[data-testid="${testId}"][data-hydrated]`)).toBeVisible();

test.describe.configure({ mode: "serial" });
test.beforeAll(resetData);
test.afterAll(resetData);

test("edit the profile and the changes stick", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/settings");
  await ready(page, "profile-form");
  await page.getByTestId("field-targetLocations").fill("Toronto\nNew York");
  await page.getByTestId("field-tracks").fill("Full-stack\nFrontend");
  await page.getByRole("button", { name: "Add proof point" }).click();
  await page.getByLabel("Proof point name").fill("Test App");
  await page.getByLabel("One-liner").fill("Built a test app");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();

  await page.reload();
  await ready(page, "profile-form");
  await expect(page.getByTestId("field-targetLocations")).toHaveValue("Toronto\nNew York");
  await expect(page.getByTestId("field-tracks")).toHaveValue("Full-stack\nFrontend");
  await expect(page.getByLabel("Proof point name")).toHaveValue("Test App");
});

test("searches: create, copy, change a weight, restore the old version", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/settings/searches");
  await ready(page, "searches");
  await expect(page.getByTestId("no-searches")).toBeVisible();
  await page.getByRole("button", { name: "New search" }).click();
  await expect(page.getByTestId("search-editor")).toBeVisible();
  // Defaults come from the profile saved in the first test.
  await expect(page.getByTestId("field-locations")).toHaveValue("Toronto\nNew York");

  await page.getByTestId("search-name").fill("NYC full-stack");
  await page.getByRole("button", { name: "Save search" }).click();
  await expect(page.getByTestId("search-status")).toHaveText("Saved.");
  await expect(page.getByTestId("search-tab")).toHaveText(["NYC full-stack"]);

  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(page.getByTestId("search-tab")).toHaveCount(2);
  await expect(page.getByTestId("search-name")).toHaveValue("Copy of NYC full-stack");
  await page.getByTestId("search-name").fill("Toronto startups");
  await page.getByTestId("field-locations").fill("Toronto");
  await page.getByRole("button", { name: "Save search" }).click();
  await expect(page.getByTestId("search-tab")).toHaveText(["NYC full-stack", "Toronto startups"]);

  // Change a weight on the first search, then roll it back.
  await page.getByTestId("search-tab").first().click();
  await page.getByTestId("advanced").locator("summary").click();
  const weight = page.locator('input[name="weight-location"]');
  const before = await weight.inputValue();
  await weight.fill("9");
  await page.getByRole("button", { name: "Save search" }).click();
  await expect(page.getByTestId("history-row")).toHaveCount(3);
  await page.getByTestId("advanced").locator("summary").click();
  await expect(weight).toHaveValue("9");

  await page.getByTestId("history-row").filter({ hasText: "Version 2" }).getByRole("button", { name: "Restore" }).click();
  await expect(page.getByTestId("history-row")).toHaveCount(4);
  await page.reload();
  await ready(page, "searches");
  await page.getByTestId("advanced").locator("summary").click();
  await expect(page.locator('input[name="weight-location"]')).toHaveValue(before);

  // Bad settings are refused with a reason.
  for (const box of await page.getByTestId("sources").locator("input[type=checkbox]").all()) await box.uncheck();
  await page.getByRole("button", { name: "Save search" }).click();
  await expect(page.getByTestId("form-error")).toContainText("at least one source");
});

test("import keys: shown once, listed by prefix, revocable", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/settings/ai");
  await ready(page, "keys");
  await page.getByTestId("key-name").fill("Claude Desktop");
  await page.getByRole("button", { name: "Create key" }).click();
  const value = page.getByTestId("new-key-value");
  await expect(value).toHaveText(/^jhc_[0-9a-f]{48}$/);
  const key = (await value.textContent())!;
  await expect(page.getByTestId("key-row")).toHaveCount(1);
  await expect(page.getByTestId("key-row")).toContainText(key.slice(0, 12));

  await page.reload();
  await ready(page, "keys");
  await expect(page.getByTestId("new-key")).toHaveCount(0);
  expect(await page.content()).not.toContain(key);

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByTestId("key-revoked")).toBeVisible();

  await page.getByTestId("key-name").fill("Second key");
  await page.getByRole("button", { name: "Create key" }).click();
  await expect(page.getByTestId("key-row")).toHaveCount(2);
});
