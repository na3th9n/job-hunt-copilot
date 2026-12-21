/**
 * Milestone 4: create an import key, POST leads to /api/import, see them on
 * Leads with score and why, look at the filtered-out view, upload a results
 * file, and see the setup steps and prompts on Settings → Connect your AI.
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
  for (const t of ["filtered_out", "applications", "leads", "runs", "search_configs", "import_keys", "profiles"]) await admin.from(t).delete().eq("user_id", userId);
}

const ready = (page: Page, testId: string) => expect(page.locator(`[data-testid="${testId}"][data-hydrated]`)).toBeVisible();

const today = new Date().toISOString().slice(0, 10);
const lead = (company: string, over: Record<string, unknown> = {}) => ({
  company,
  role: "Software Engineer, New Grad",
  location: "New York, NY",
  remote: "hybrid",
  track: "Full-stack",
  postedAt: today,
  source: "ats",
  sourceUrl: "https://jobs.example.com",
  applyUrl: `https://jobs.example.com/${company.toLowerCase().replace(/\W/g, "")}`,
  notes: { what: `${company} makes made-up software.`, size: "~100 people." },
  why: `New-grad full-stack role at ${company} in NYC.`,
  factors: { skill_fit: 1, company_tier: 1, location: 1, reachability: 0.6, experience: 1, comp: 0.6 },
  verifiedLive: true,
  ...over,
});

test.describe.configure({ mode: "serial" });
test.beforeAll(resetData);
test.afterAll(resetData);

let key = "";

test("Connect your AI shows setup steps and every prompt with a copy button", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/settings/ai");
  await ready(page, "keys");
  await expect(page.getByTestId("desktop-config")).toContainText("mcp-remote");
  await expect(page.getByTestId("desktop-config")).toContainText("/api/mcp");
  await expect(page.getByTestId("import-link-example")).toContainText("/api/import");
  await expect(page.getByTestId("prompt-version")).not.toBeEmpty();
  await expect(page.getByTestId("copy-prompt-job-search")).toBeVisible();
  // The prompt includes the hard rules.
  await page.getByTestId("prompt").filter({ has: page.locator('[data-testid="copy-prompt-job-search"]') }).locator("summary").click();
  await expect(page.getByTestId("prompt-text").first()).toContainText("Draft only");

  await page.getByTestId("key-name").fill("e2e AI");
  await page.getByRole("button", { name: "Create key" }).click();
  key = (await page.getByTestId("new-key-value").textContent())!;
  expect(key).toMatch(/^jhc_/);
});

test("the import link refuses a missing key and saves leads for a good one", async ({ request }) => {
  const noKey = await request.post("/api/import", { data: { calls: [{ tool: "get_profile" }] } });
  expect(noKey.status()).toBe(401);

  const res = await request.post("/api/import", {
    headers: { Authorization: `Bearer ${key}` },
    data: {
      calls: [
        { tool: "start_run", input: { kind: "job_search" } },
        { tool: "save_leads", input: { runId: "$run", leads: [lead("Alpha Labs"), lead("Beta Works", { factors: { skill_fit: 0.3, company_tier: 0.2, location: 0.4, experience: 0.5 }, postedAt: undefined }), lead("Bad Link", { applyUrl: "nope" })] } },
        { tool: "log_filtered_out", input: { runId: "$run", items: [{ source: "simplify", company: "Arms Co", role: "SWE", reason: "Defense company" }, { source: "web", company: "Old Co", role: "SWE III", reason: "Needs 5+ years" }] } },
        { tool: "finish_run", input: { runId: "$run", summary: "e2e run" } },
      ],
    },
  });
  const body = await res.json();
  expect(body.results[1].result).toMatchObject({ added: 2, rejected: 1 });
});

test("leads show score, band and why; the panel shows the breakdown", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/leads");
  await ready(page, "data-table");
  const rows = page.getByTestId("data-table").locator("tbody tr");
  await expect(rows).toHaveCount(2);
  const alpha = rows.filter({ hasText: "Alpha Labs" });
  await expect(alpha.getByTestId("lead-why")).toContainText("New-grad full-stack role at Alpha Labs");
  await expect(alpha.getByTestId("lead-score")).not.toBeEmpty();
  await alpha.click();
  await expect(page.getByTestId("panel-why")).toContainText("Alpha Labs");
  await expect(page.getByTestId("panel-verified")).not.toHaveText("–");
  await page.getByTestId("score-breakdown").locator("summary").click();
  await expect(page.getByTestId("score-factor")).toHaveCount(7);
  // Best band first: Alpha (band 1) above Beta.
  await expect(rows.first()).toContainText("Alpha Labs");
});

test("the filtered-out view lists skipped postings with their reasons", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/leads");
  await page.getByTestId("filtered-link").click();
  await ready(page, "filtered-view");
  await expect(page.getByTestId("filtered-row")).toHaveCount(2);
  await expect(page.getByTestId("filtered-reason").first()).toBeVisible();
  await expect(page.getByTestId("filtered-table")).toContainText("Defense company");
  await page.getByRole("button", { name: /Defense/ }).click();
  await expect(page.getByTestId("filtered-row")).toHaveCount(1);
});

test("upload a results file", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/import");
  await ready(page, "results-upload");
  const file = {
    calls: [
      { tool: "save_leads", input: { leads: [lead("Gamma Corp"), lead("Alpha Labs")] } },
      { tool: "log_filtered_out", input: { items: [{ source: "yc", company: "Intern Inc", role: "Intern", reason: "Internship" }] } },
    ],
  };
  await page.getByTestId("results-file").setInputFiles({ name: "results.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page.getByTestId("results-item")).toHaveCount(2);
  await expect(page.getByTestId("results-item").first()).toContainText("1 added, 1 already saved, 0 rejected");

  await page.getByTestId("results-file").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("not json") });
  await expect(page.getByTestId("results-error")).toContainText("valid JSON");

  await page.goto("/leads");
  await ready(page, "data-table");
  await expect(page.getByTestId("data-table").getByText("Gamma Corp", { exact: true })).toBeVisible();
});
