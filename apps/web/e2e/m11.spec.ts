import { expect, test, type Page, type Request } from "@playwright/test";
import { signIn } from "./auth";
import { E2E_USERS } from "./global-setup";
import { localSupabase } from "./local-env.mjs";

/**
 * The public demo (M11): open to anyone, made-up data in the browser only.
 * Every test also checks that nothing left the page for Supabase, an API route
 * or a server action.
 */
const supabaseHost = new URL(localSupabase().url).port;
const PAGES: Array<[string, string]> = [
  ["/demo", "How it works"],
  ["/demo/today", "Today"],
  ["/demo/leads", "Leads"],
  ["/demo/leads/filtered", "Filtered out"],
  ["/demo/applications", "Applications"],
  ["/demo/inbox", "Inbox"],
  ["/demo/outreach", "Outreach"],
  ["/demo/companies", "Companies"],
  ["/demo/companies/placeholder%20labs", "Placeholder Labs"],
  ["/demo/settings", "Settings"],
  ["/demo/settings/searches", "Settings"],
  ["/demo/settings/ai", "Settings"],
  ["/demo/settings/data", "Settings"],
  ["/demo/import", "Import"],
  ["/demo/runs", "Runs"],
];

let bad: string[] = [];
const watch = (r: Request) => {
  const url = new URL(r.url());
  if (url.protocol === "data:") return;
  const leaks =
    url.port === supabaseHost || url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/") || r.headers()["next-action"] !== undefined || !["GET", "HEAD"].includes(r.method());
  if (leaks) bad.push(`${r.method()} ${r.url()}`);
};

test.beforeEach(({ page }) => {
  bad = [];
  page.on("request", watch);
  page.on("websocket", (ws) => bad.push(`websocket ${ws.url()}`));
});
test.afterEach(() => expect(bad).toEqual([]));

/** Pages you've left stay in the document, hidden, so only look at what's on screen. */
const onScreen = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true });

const nav = (page: Page, name: string) => page.locator("aside").getByRole("link", { name, exact: true }).click();

test("a signed-out visitor can open every demo page", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const [path, heading] of PAGES) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByTestId("demo-banner")).toBeVisible();
    // Every in-app link stays inside the demo (or goes back to sign-in).
    const hrefs = await page.locator('a[href^="/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
    expect(hrefs.filter((h) => h !== "/login" && h !== "/demo" && !h.startsWith("/demo/"))).toEqual([]);
  }
  expect(errors).toEqual([]);
});

test("the sign-in page offers the demo, and the demo leads back", async ({ page }) => {
  await page.goto("/login");
  await page.getByTestId("try-demo").click();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.getByTestId("how-it-works")).toBeVisible();
  await page.getByRole("link", { name: "Back to sign-in" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("leads can be sorted and worked, and the change carries to other pages until a refresh", async ({ page }) => {
  // Open Applications first: a page already visited must still show later changes.
  await page.goto("/demo/applications");
  await expect(onScreen(page, "row").first()).toBeVisible();
  await nav(page, "Leads");
  await expect(onScreen(page, "side-panel")).toBeVisible();
  // The top lead is Placeholder Labs' new-grad role.
  await expect(onScreen(page, "side-panel")).toContainText("Placeholder Labs");
  await onScreen(page, "side-panel").getByRole("button", { name: /^Applied/ }).click();
  await expect(onScreen(page, "toast")).toContainText("added to Applications");
  await nav(page, "Applications");
  await expect(onScreen(page, "row").filter({ hasText: "Placeholder Labs" }).filter({ hasText: "Software Engineer, New Grad" })).toBeVisible();

  await nav(page, "Leads");
  await onScreen(page, "draft-outreach").click();
  await expect(onScreen(page, "outreach-msg")).toContainText("outreach queue");
  await onScreen(page, "paste-link-url").fill("https://jobs.example.com/123");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(onScreen(page, "paste-link-notice")).toContainText("Queued");

  await page.reload();
  await expect(onScreen(page, "job-link").filter({ hasText: "jobs.example.com" })).toHaveCount(0);
});

test("today, inbox and outreach actions work", async ({ page }) => {
  await page.goto("/demo/today");
  await page.getByRole("button", { name: "Mark all read" }).click();
  await expect(onScreen(page, "unread-count")).toHaveCount(0);
  await page.getByRole("button", { name: "Run my daily jobs now" }).click();
  await expect(onScreen(page, "run-daily")).toContainText("Demo:");

  await nav(page, "Inbox");
  await expect(onScreen(page, "inbox-item")).toHaveCount(3);
  await onScreen(page, "mark-done").first().click();
  await expect(onScreen(page, "inbox-item")).toHaveCount(2);

  await nav(page, "Outreach");
  const card = onScreen(page, "contact-card").filter({ hasText: "Riley Madeup" });
  await card.getByTestId("confirm-contact").click();
  await expect(card).toHaveAttribute("data-confirmed", "true");
  await card.getByTestId("mark-sent").click();
  await expect(card.getByTestId("date-sent")).toBeVisible();
});

test("companies, settings, runs and import work or say they're off", async ({ page }) => {
  await page.goto("/demo/companies");
  await page.getByLabel("Company to watch").fill("Invented Rockets");
  await page.getByRole("button", { name: "Watch", exact: true }).first().click();
  await page.getByRole("link", { name: "Invented Rockets" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Invented Rockets" })).toBeVisible();
  await onScreen(page, "network-button").click();
  await expect(onScreen(page, "network-button")).toContainText("Networking queued");

  await nav(page, "Settings");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved.");
  await page.getByRole("link", { name: "Searches" }).click();
  await page.getByRole("button", { name: "Save search" }).click();
  await expect(onScreen(page, "search-status")).toHaveText("Saved.");
  await page.getByRole("link", { name: "Connect your AI", exact: true }).click();
  await onScreen(page, "key-name").fill("My test key");
  await page.getByRole("button", { name: "Create key" }).click();
  await expect(onScreen(page, "new-key-value")).toContainText("not-real");
  await page.getByRole("link", { name: "Your data" }).click();
  await onScreen(page, "delete-confirm").fill("delete my data");
  await page.getByRole("button", { name: "Delete my account and data" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Off in the demo" })).toBeVisible();

  await nav(page, "Runs");
  await page.getByRole("button", { name: "Test run" }).click();
  await expect(page.getByText("Demo test run finished.")).toBeVisible();

  await nav(page, "Import");
  await onScreen(page, "csv-input").setInputFiles({
    name: "Jobs.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Company,Position,Date Applied,Status\nInvented Rockets,Engineer,2026-01-05,Applied\n"),
  });
  await page.getByRole("button", { name: "Import 1 new" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Imported 1 row" })).toBeVisible();
  await onScreen(page, "results-file").setInputFiles({ name: "r.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(onScreen(page, "results-error")).toContainText("Off in the demo");
});

test("a signed-in user in the demo sees only made-up data and changes nothing real", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/demo/leads");
  await expect(onScreen(page, "user-name")).toHaveText("Alex Example");
  await onScreen(page, "side-panel").getByRole("button", { name: /^Skip/ }).click();
  await expect(onScreen(page, "toast")).toContainText("Skipped");
});

test("only /demo is public: other pages and writes stay shut", async ({ page, request }) => {
  for (const path of ["/leads", "/today", "/settings", "/admin", "/demox", "/demo-leads", "/demo/../leads"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/login$/);
  }
  // A server action is a POST to a page's address; none gets through under /demo.
  for (const path of ["/demo", "/demo/leads", "/demo/companies/x.png"]) {
    const res = await request.post(path, { headers: { "next-action": "0".repeat(42) }, data: "[]" });
    expect(res.status()).toBe(405);
  }
});
