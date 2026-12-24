/**
 * Milestone 2: import the Sheet, triage leads with the keyboard, edit
 * application notes. Uses the made-up CSVs in packages/core/test/fixtures.
 */
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import path from "node:path";
import { signIn } from "./auth";
import { E2E_USERS } from "./global-setup";
import { localSupabase } from "./local-env.mjs";

const FIXTURES = path.resolve(process.cwd(), "../../packages/core/test/fixtures");

async function resetData() {
  const local = localSupabase();
  const admin = createClient(local.url, local.secretKey, { auth: { persistSession: false } });
  const { data } = await admin.auth.admin.listUsers();
  const userId = data.users.find((u) => u.email === E2E_USERS.allowed.email)!.id;
  for (const t of ["outreach", "contacts", "applications", "leads"]) await admin.from(t).delete().eq("user_id", userId);
}

/** Waits until the page's code is running, so clicks, keys and uploads are handled. */
const ready = (page: Page, testId = "data-table") => expect(page.locator(`[data-testid="${testId}"][data-hydrated]`)).toBeVisible();

async function importFile(page: Page, name: string, expectNew: number) {
  await expect(page.locator('[data-testid="csv-input"][data-hydrated]')).toHaveCount(1);
  await page.getByTestId("csv-input").setInputFiles(path.join(FIXTURES, name));
  const card = page.getByTestId("import-file").first();
  await expect(card.getByTestId("count-New")).toHaveText(String(expectNew));
  return card;
}

test.describe.configure({ mode: "serial" });

test.beforeAll(resetData);
test.afterAll(resetData);

test("import a CSV: preview, import, then importing again finds nothing new", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/import");

  const leads = await importFile(page, "leads.csv", 4);
  await expect(leads.getByLabel("Sheet tab")).toHaveValue("leads");
  await expect(leads.getByTestId("count-Can't read")).toHaveText("2");
  await expect(leads.getByText('Unknown status "Archived"')).toBeVisible();
  await leads.getByRole("button", { name: "Import 4 new" }).click();
  await expect(leads.getByText("✓ Imported 4 rows")).toBeVisible();

  const jobs = await importFile(page, "jobs.csv", 5);
  await jobs.getByRole("button", { name: "Import 5 new" }).click();
  await expect(jobs.getByText("✓ Imported 5 rows")).toBeVisible();

  const again = await importFile(page, "leads.csv", 0);
  await expect(again.getByTestId("count-Already imported")).toHaveText("4");
  await expect(again.getByRole("button", { name: /Import/ })).toBeDisabled();

  await page.getByRole("link", { name: "Leads" }).click();
  await ready(page);
  await page.getByLabel("Status").selectOption("");
  await expect(page.getByTestId("row")).toHaveCount(4);
});

test("leads: filter, move with j/k, skip with s, and it sticks after a refresh", async ({ page, context }) => {
  // Acme and Globex are both priority 1 and were imported in the same instant, so
  // their order is otherwise up to the database: make Globex the older one.
  const local = localSupabase();
  const admin = createClient(local.url, local.secretKey, { auth: { persistSession: false } });
  await admin.from("leads").update({ created_at: "2026-01-01T00:00:00Z" }).eq("company_name", "Globex");

  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/leads");
  await ready(page);
  // Default view: Not applied, priority 1 first.
  await expect(page.getByTestId("row")).toHaveCount(2);
  await page.getByLabel("Priority").selectOption("1");
  await expect(page.getByTestId("row").first()).toContainText("Acme Robotics");
  await expect(page.getByTestId("side-panel")).toContainText("robots for warehouses");

  await page.keyboard.press("j");
  await expect(page.getByTestId("side-panel")).toContainText("Globex");
  // The list updates straight away; wait for the save itself before reloading.
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && Boolean(r.request().postData()?.includes('"skipped"')));
  await page.keyboard.press("s");
  await expect(page.getByTestId("toast")).toHaveText("Globex: Skipped");
  await saved;
  await expect(page.getByTestId("row")).toHaveCount(1);

  await page.reload();
  await ready(page);
  await page.getByLabel("Status").selectOption("skipped");
  await expect(page.getByTestId("row").filter({ hasText: "Globex" })).toHaveCount(1);
});

test("leads: Mark applied links to the imported application instead of duplicating it", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/leads");
  await ready(page);
  await expect(page.getByTestId("side-panel")).toContainText("Acme Robotics");
  await page.keyboard.press("a");
  await expect(page.getByTestId("toast")).toContainText("Acme Robotics: Applied");

  await page.goto("/applications");
  await ready(page);
  await page.getByLabel("Status").selectOption("");
  await expect(page.getByTestId("row").filter({ hasText: "Acme Robotics" })).toHaveCount(1);
});

test("applications: edit notes in the side panel, and they stick", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/applications");
  await ready(page);
  await page.getByTestId("row").filter({ hasText: "Initech" }).click();
  const panel = page.getByTestId("side-panel");
  await expect(panel).toContainText("Full-Stack Engineer");
  const note = `Note ${Date.now()}`;
  await panel.getByLabel("Notes").fill(note);
  await panel.getByRole("button", { name: "Save notes" }).click();
  await expect(panel.getByText("Saved", { exact: true })).toBeVisible();

  await page.reload();
  await ready(page);
  await page.getByTestId("row").filter({ hasText: "Initech" }).click();
  await expect(page.getByTestId("side-panel").getByLabel("Notes")).toHaveValue(note);
});
