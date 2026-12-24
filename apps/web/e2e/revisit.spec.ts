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
  for (const t of ["applications", "leads"]) await client.from(t).delete().eq("user_id", userId);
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
