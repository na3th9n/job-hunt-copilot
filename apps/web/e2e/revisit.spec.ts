/**
 * Going back to a page you already visited shows current data. Next keeps
 * recently left pages mounted but hidden (Cache Components), so their state
 * outlives the data it was copied from.
 */
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { signIn } from "./auth";
import { E2E_USERS } from "./global-setup";
import { localSupabase } from "./local-env.mjs";

const COMPANY = "Revisit E2E Co";

async function admin() {
  const local = localSupabase();
  const client = createClient(local.url, local.secretKey, { auth: { persistSession: false } });
  const { data } = await client.auth.admin.listUsers();
  return { client, userId: data.users.find((u) => u.email === E2E_USERS.allowed.email)!.id };
}

async function resetData() {
  const { client, userId } = await admin();
  for (const t of ["applications", "leads", "profiles", "tracks", "user_company_prefs"]) await client.from(t).delete().eq("user_id", userId);
  await client.from("companies").delete().eq("name", COMPANY);
}

/** Hidden pages stay in the document, so only look at the one on screen. */
const shown = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true });
const ready = (page: Page) => expect(page.locator('[data-testid="data-table"][data-hydrated]').filter({ visible: true })).toBeVisible();
const nav = (page: Page, name: string) => page.getByRole("link", { name, exact: true }).click();

test.describe.configure({ mode: "serial" });
test.beforeEach(resetData);
test.afterAll(resetData);

for (const how of ["the sidebar", "the Back button"]) {
  test(`a lead marked applied shows up in Applications (${how}), and filters are kept`, async ({ page, context }) => {
    const { client, userId } = await admin();
    const { error } = await client.from("leads").insert({
      user_id: userId,
      company_name: COMPANY,
      role_title: "Software Engineer",
      source: "manual",
      dedupe_key: "revisit e2e co|software engineer|",
    });
    expect(error).toBeNull();
    await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);

    await page.goto("/applications");
    await ready(page);
    await expect(shown(page, "row")).toHaveCount(0);
    await page
      .getByPlaceholder(/search/i)
      .filter({ visible: true })
      .fill("revisit");

    await nav(page, "Leads");
    await ready(page);
    await expect(shown(page, "side-panel")).toContainText(COMPANY);
    await page.keyboard.press("a");
    await expect(shown(page, "toast")).toContainText("added to Applications");

    if (how === "the sidebar") await nav(page, "Applications");
    else await page.goBack();
    await expect(shown(page, "row")).toHaveCount(1);
    await expect(shown(page, "row")).toContainText(COMPANY);
    await expect(page.getByPlaceholder(/search/i).filter({ visible: true })).toHaveValue("revisit");
  });
}

/** The data changes elsewhere (another tab, another device) while a form page is kept hidden. */
test("the profile form shows newer values on return, keeps what you typed, and doesn't overwrite on save", async ({ page, context }) => {
  const { client, userId } = await admin();
  await client.from("profiles").insert({ user_id: userId, name: "Old Name", school: "Old School" });
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  const field = (label: string) => page.getByLabel(label, { exact: true }).filter({ visible: true });

  await page.goto("/settings");
  await expect(page.locator('[data-testid="profile-form"][data-hydrated]')).toBeVisible();
  await field("Start date").fill("May 2027  "); // unsaved
  await nav(page, "Leads");
  await ready(page);
  await client.from("profiles").update({ school: "New School" }).eq("user_id", userId);
  await nav(page, "Settings");

  await expect(field("School")).toHaveValue("New School");
  await expect(field("Start date")).toHaveValue("May 2027  ");
  await field("Name").fill("Typed Name");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  const { data } = await client.from("profiles").select("name, school, start_date_constraints").eq("user_id", userId).single();
  expect(data).toEqual({ name: "Typed Name", school: "New School", start_date_constraints: "May 2027" });

  // What was saved (trimmed by the app) no longer counts as typed, so it follows later changes.
  await nav(page, "Leads");
  await client.from("profiles").update({ start_date_constraints: "June 2027" }).eq("user_id", userId);
  await nav(page, "Settings");
  await expect(field("Start date")).toHaveValue("June 2027");
});

test("the welcome form shows newer values on return", async ({ page, context }) => {
  const { client, userId } = await admin();
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  const school = page.getByTestId("field-school").filter({ visible: true });
  const banner = page.getByRole("link", { name: /finish setting up/i });

  await page.goto("/leads");
  await banner.click();
  await expect(page.locator('[data-testid="welcome"][data-hydrated]')).toBeVisible();
  await expect(school).toHaveValue("");
  await nav(page, "Leads");
  await client.from("profiles").insert({ user_id: userId, school: "New School" });
  await banner.click();
  await expect(school).toHaveValue("New School");
});

test("company settings show newer values on return and saving keeps them", async ({ page, context }) => {
  const { client, userId } = await admin();
  const { data: company } = await client.from("companies").insert({ name: COMPANY, added_by_user: true }).select("id").single();
  await client.from("user_company_prefs").insert({ user_id: userId, company_id: company!.id, notes: "old notes" });
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  const prefs = page.getByTestId("company-prefs").filter({ visible: true });
  const open = () => page.getByRole("link", { name: COMPANY }).click();

  await page.goto("/companies");
  await open();
  await expect(prefs.getByLabel("Notes")).toHaveValue("old notes");
  await nav(page, "Companies");
  await client.from("user_company_prefs").update({ notes: "new notes" }).eq("user_id", userId);
  await open();

  await expect(prefs.getByLabel("Notes")).toHaveValue("new notes");
  await prefs.getByLabel("Tier").selectOption("2");
  await prefs.getByRole("button", { name: "Save" }).click();
  await expect(prefs.getByTestId("prefs-status")).toHaveText("Saved.");
  const { data } = await client.from("user_company_prefs").select("notes, tier_override").eq("user_id", userId).single();
  expect(data).toEqual({ notes: "new notes", tier_override: 2 });
});
