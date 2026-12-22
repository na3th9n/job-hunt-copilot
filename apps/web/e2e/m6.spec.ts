/**
 * Milestone 6: application tracking. The user's AI posts email events to the
 * import link; the application's status changes and a "needs reply" email
 * shows up on the Inbox page, where it can be marked done and undone.
 * Uses its own made-up user so it doesn't collide with other specs.
 */
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { signIn } from "./auth";
import { localSupabase } from "./local-env.mjs";

const USER = { email: "e2e-m6-tracking@test.local", password: "e2e-password-123" };
const ready = (page: Page, testId: string) => expect(page.locator(`[data-testid="${testId}"][data-hydrated]`)).toBeVisible();

let userId = "";
let key = "";

async function admin() {
  const local = localSupabase();
  return createClient(local.url, local.secretKey, { auth: { persistSession: false } });
}

async function resetData() {
  const db = await admin();
  for (const t of ["inbox_items", "application_events", "applications", "company_aliases", "notifications", "runs", "import_keys"]) {
    await db.from(t).delete().eq("user_id", userId);
  }
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const local = localSupabase();
  const db = await admin();
  const { data: created, error } = await db.auth.admin.createUser({ email: USER.email, password: USER.password, email_confirm: true });
  if (error && !/already/i.test(error.message)) throw error;
  userId = created?.user?.id ?? (await db.auth.admin.listUsers()).data.users.find((u) => u.email === USER.email)!.id;
  await db.from("allow_list").upsert({ email: USER.email });
  await resetData();

  // An import key, made as the user (keys are only ever shown once).
  const asUser = createClient(local.url, local.publishableKey, { auth: { persistSession: false } });
  const { error: signInError } = await asUser.auth.signInWithPassword(USER);
  if (signInError) throw signInError;
  const { data: k, error: keyError } = await asUser.rpc("create_import_key", { p_name: "e2e m6" });
  if (keyError) throw keyError;
  key = k as string;

  await db.from("applications").insert({
    user_id: userId,
    company_name: "Testco Inc",
    position: "Software Engineer, New Grad",
    status: "applied",
    date_applied: "2026-12-01",
    dedupe_key: "e2e-m6-testco",
  });
});

test.afterAll(async () => {
  await resetData();
});

test("email events from the import link update the application and fill the Inbox", async ({ page, context, request }) => {
  const res = await request.post("/api/import", {
    headers: { Authorization: `Bearer ${key}` },
    data: {
      calls: [
        { tool: "start_run", input: { kind: "tracking" } },
        {
          tool: "record_email_events",
          input: {
            runId: "$run",
            events: [
              {
                gmailMessageId: "e2e-m6-oa-1",
                receivedAt: "2026-12-18T15:00:00Z",
                kind: "oa",
                company: "Testco",
                position: "SWE New Grad 2026",
                fromLabel: "Testco careers",
                summary: "CodeSignal assessment invite, due in 7 days.",
              },
              {
                gmailMessageId: "e2e-m6-reply-1",
                receivedAt: "2026-12-19T10:00:00Z",
                kind: "needs_reply",
                company: "Testco",
                fromLabel: "Recruiter at Testco",
                summary: "Recruiter asks for availability for a 30-minute call next week.",
              },
            ],
          },
        },
        { tool: "finish_run", input: { runId: "$run", summary: "2 emails recorded." } },
      ],
    },
  });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.results[1].result.results).toMatchObject([
    { result: "matched", statusChange: { from: "applied", to: "oa" } },
    { result: "matched", inbox: true },
  ]);

  // A pasted email body is refused.
  const refused = await request.post("/api/import", {
    headers: { Authorization: `Bearer ${key}` },
    data: {
      tool: "record_email_events",
      input: { events: [{ gmailMessageId: "e2e-m6-body", receivedAt: "2026-12-19T10:00:00Z", kind: "other", company: "Testco", summary: "From: hr@testco.test\nSubject: hi" }] },
    },
  });
  expect(refused.status()).toBe(207);
  expect((await refused.json()).results[0].error).toMatch(/never stores email bodies/);

  await signIn(context, USER.email, USER.password);
  await page.goto("/applications");
  await expect(page.getByTestId("app-status").first()).toHaveText("OA");
  await page.getByText("Software Engineer, New Grad").first().click();
  await expect(page.getByTestId("side-panel")).toContainText("Online assessment: CodeSignal assessment invite");

  await page.goto("/inbox");
  await ready(page, "inbox");
  const item = page.getByTestId("inbox-item");
  await expect(item).toHaveCount(1);
  await expect(item).toContainText("Recruiter at Testco");
  await expect(item.getByTestId("inbox-summary")).toHaveText("Recruiter asks for availability for a 30-minute call next week.");
  await expect(item.getByTestId("inbox-application")).toContainText("Testco Inc · Software Engineer, New Grad");
  await expect(item.getByTestId("open-gmail")).toHaveAttribute("href", "https://mail.google.com/mail/u/0/#all/e2e-m6-reply-1");

  // Mark done → gone from the list, undo brings it back; done sticks after a reload.
  await item.getByTestId("mark-done").click();
  await expect(page.getByTestId("inbox-empty")).toBeVisible();
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("inbox-item")).toHaveCount(1);
  await page.getByTestId("mark-done").click();
  await expect(page.getByTestId("inbox-empty")).toBeVisible();
  await page.waitForTimeout(500);
  await page.reload();
  await ready(page, "inbox");
  await expect(page.getByTestId("inbox-empty")).toBeVisible();
  await page.getByTestId("toggle-done").click();
  await expect(page.getByTestId("inbox-done-list").getByTestId("inbox-item")).toHaveCount(1);
});

test("company aliases: add and remove", async ({ page, context }) => {
  await signIn(context, USER.email, USER.password);
  await page.goto("/inbox");
  await ready(page, "inbox");
  await page.getByTestId("alias-input").fill("Twitch");
  await page.getByTestId("alias-company").fill("Amazon");
  await page.getByTestId("alias-add").click();
  await expect(page.getByTestId("alias-row")).toHaveText([/twitch\s*→\s*Amazon/]);
  await page.getByRole("button", { name: "Remove alias twitch" }).click();
  await expect(page.getByTestId("alias-row")).toHaveCount(0);
});
