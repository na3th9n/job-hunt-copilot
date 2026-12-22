/**
 * Milestone 5 (app side): paste a job link → it's queued for the user's AI →
 * pasting the same link again is refused, as is a link that's already a lead.
 */
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { signIn } from "./auth";
import { E2E_USERS } from "./global-setup";
import { localSupabase } from "./local-env.mjs";

const LINK = "https://jobs.example.com/m5-e2e/12345";
const LEAD_LINK = "https://jobs.example.com/m5-e2e/lead-999";

async function admin() {
  const local = localSupabase();
  const client = createClient(local.url, local.secretKey, { auth: { persistSession: false } });
  const { data } = await client.auth.admin.listUsers();
  const userId = data.users.find((u) => u.email === E2E_USERS.allowed.email)!.id;
  return { client, userId };
}

async function resetData() {
  const { client, userId } = await admin();
  await client.from("queue_items").delete().eq("user_id", userId).eq("kind", "job_link");
  await client.from("leads").delete().eq("user_id", userId).eq("apply_url", LEAD_LINK);
}

const ready = (page: Page) => expect(page.locator('[data-testid="paste-link"][data-hydrated]')).toBeVisible();

test.describe.configure({ mode: "serial" });
test.beforeAll(resetData);
test.afterAll(resetData);

test("paste a job link: queued, then a duplicate is refused", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/leads");
  await ready(page);

  // Not a link
  await page.getByTestId("paste-link-url").fill("not a link");
  await page.getByTestId("paste-link").getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("paste-link-error")).toBeVisible();

  // A good link is queued and listed
  await page.getByTestId("paste-link-url").fill(LINK);
  await page.getByTestId("paste-link").getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("paste-link-notice")).toContainText("Queued");
  const row = page.getByTestId("job-link").filter({ hasText: LINK });
  await expect(row).toHaveAttribute("data-status", "open");
  await expect(row).toContainText("Waiting for your AI");

  // Still there after a reload
  await page.reload();
  await ready(page);
  await expect(page.getByTestId("job-link").filter({ hasText: LINK })).toBeVisible();

  // The same link again (with tracking bits) is refused
  await page.getByTestId("paste-link-url").fill(`${LINK}/?utm_source=x`);
  await page.getByTestId("paste-link").getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("paste-link-error")).toContainText("already waiting");
  await expect(page.getByTestId("job-link").filter({ hasText: "m5-e2e/12345" })).toHaveCount(1);
});

test("a link that's already a lead is refused", async ({ page, context }) => {
  const { client, userId } = await admin();
  await client.from("leads").insert({
    user_id: userId,
    company_name: "M5 E2E Co",
    role_title: "Software Engineer",
    source: "manual",
    apply_url: LEAD_LINK,
    dedupe_key: "m5 e2e co|software engineer|",
  });
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/leads");
  await ready(page);
  await page.getByTestId("paste-link-url").fill(LEAD_LINK);
  await page.getByTestId("paste-link").getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("paste-link-error")).toContainText("already have a lead");
});
