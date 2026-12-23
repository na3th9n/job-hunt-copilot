/**
 * Milestone 10: Office Tower. One run-through on the real running app with a made-up
 * user: start a run, Outreach (real record becomes "sent"), Apply at the same company
 * (Referral), clear a floor, win the run, buy a desk item, Calm mode, the daily Outreach
 * cap, and Classic view. Set M10_SHOTS=1 to save one screenshot per new screen.
 */
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import path from "node:path";
import { signIn } from "./auth";
import { localSupabase } from "./local-env.mjs";

const USER = { email: "e2e-m10@test.local", password: "e2e-password-m10" };
const local = localSupabase();
const admin = createClient(local.url, local.secretKey, { auth: { persistSession: false } });
let sql: ReturnType<typeof postgres>;
let userId = "";

async function reset() {
  for (const t of ["game_rewards", "game_runs", "game_profile", "outreach", "contacts", "applications", "leads"]) await admin.from(t).delete().eq("user_id", userId);
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const found = list.users.find((u) => u.email === USER.email);
  if (found) userId = found.id;
  else {
    const { data, error } = await admin.auth.admin.createUser({ email: USER.email, password: USER.password, email_confirm: true, user_metadata: { full_name: "E2E Player" } });
    if (error) throw error;
    userId = data.user.id;
  }
  sql = postgres(local.dbUrl, { max: 1 });
  await sql`insert into public.allow_list (email) values (${USER.email}) on conflict do nothing`;
  await reset();
  await sql`insert into public.leads (user_id, company_name, role_title, location, source, status, dedupe_key, why) values
    (${userId}, 'Acme Robotics', 'Product Analyst', 'Remote', 'manual', 'not_applied', 'acme robotics|product analyst', 'Matches your analytics projects.'),
    (${userId}, 'Globex', 'Data Analyst', 'Toronto', 'manual', 'not_applied', 'globex|data analyst', 'Strong SQL overlap.')`;
  const mk = async (name: string, company: string) =>
    (await sql`insert into public.contacts (user_id, name, company_name, contact_type, dedupe_key) values (${userId}, ${name}, ${company}, 'other', ${name}) returning id`)[0]!.id as string;
  const dana = await mk("Dana Kim", "Acme Robotics");
  const lee = await mk("Lee Park", "Globex");
  const sam = await mk("Sam Ortiz", "Initech");
  await sql`insert into public.outreach (user_id, contact_id, channel, status, connection_note, dedupe_key) values (${userId}, ${dana}, 'linkedin', 'drafted', 'Hi Dana, loved your post.', 'dana') `;
  await sql`insert into public.outreach (user_id, contact_id, channel, status, connection_note, dedupe_key) values (${userId}, ${sam}, 'linkedin', 'drafted', 'Hi Sam.', 'sam')`;
  await sql`insert into public.outreach (user_id, contact_id, channel, status, date_sent, follow_up_due, dedupe_key) values (${userId}, ${lee}, 'email', 'sent', current_date - 6, current_date - 1, 'lee')`;
});
test.afterAll(async () => {
  await reset();
  await sql.end();
});

const ready = (page: Page) => expect(page.locator('[data-testid="play"][data-hydrated]')).toBeVisible();
const shot = async (page: Page, name: string) => {
  if (process.env.M10_SHOTS) await page.screenshot({ path: path.resolve(__dirname, `../../../docs/milestones/M10-screens/${name}.png`) });
};
/** Waits for the hit animation to finish (cards are locked while it plays). */
const idle = (page: Page) => expect(page.getByTestId("play")).toHaveAttribute("data-busy", "0", { timeout: 10_000 });
const log = (page: Page) => page.getByTestId("log");
const hp = async (page: Page) => Number(await page.getByTestId("enemy-hp").getAttribute("data-hp"));

test("a full run: Outreach, Referral Apply, clear a floor, win, shop, reload", async ({ page, context }) => {
  await signIn(context, USER.email, USER.password);
  // The shake must move an inner layer, never the element that carries the scale transform.
  await page.addInitScript(() => {
    (window as unknown as { __stageClasses: string[] }).__stageClasses = [];
    new MutationObserver(() => {
      const st = document.querySelector(".ot-stage");
      if (st) (window as unknown as { __stageClasses: string[] }).__stageClasses.push(st.className);
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"] });
  });
  await page.goto("/play");
  await ready(page);
  await expect(page.getByTestId("start")).toBeVisible();
  await shot(page, "play-start");
  await page.getByTestId("start-run").click();
  await expect(page.getByTestId("enemy-name")).toContainText("HR GATEKEEPER");

  // Outreach: opens the real contacts, row details, then the real status changes.
  await page.getByTestId("card-outreach").click();
  await expect(page.getByTestId("popup-outreach")).toBeVisible();
  await expect(page.getByTestId("deck-row")).toHaveCount(2);
  await page.getByTestId("deck-row").filter({ hasText: "Dana Kim" }).click();
  await expect(page.getByTestId("deck-detail")).toContainText("Hi Dana");
  await expect(page.getByTestId("deck-detail")).toContainText("LinkedIn");
  await shot(page, "play-popup");
  await page.getByTestId("deck-row").filter({ hasText: "Dana Kim" }).getByTestId("play-outreach").click();
  await expect(log(page)).toContainText("Outreach:");
  await expect(page.getByTestId("warm-chip")).toContainText("acme robotics");
  await idle(page);
  const out = await sql`select status, date_sent from public.outreach where user_id = ${userId} and dedupe_key = 'dana'`;
  expect(out[0]!.status).toBe("sent");
  expect(out[0]!.date_sent).not.toBeNull();

  // Apply at the same company: Referral x1.5.
  await expect(page.getByTestId("card-apply")).toBeEnabled();
  await page.getByTestId("card-apply").click();
  await expect(page.getByTestId("warm-row")).toBeVisible();
  await page.getByTestId("deck-row").filter({ hasText: "Acme Robotics" }).getByTestId("play-apply").click();
  await expect(log(page)).toContainText("Referral x1.5");
  await idle(page);
  const lead = await sql`select status from public.leads where user_id = ${userId} and company_name = 'Acme Robotics'`;
  expect(lead[0]!.status).toBe("applied");
  const rewards = await sql`select action_key from public.game_rewards where user_id = ${userId}`;
  expect(rewards.length).toBe(2);
  await shot(page, "play-battle");

  // Reload mid-run: the run resumes and paid actions don't pay again.
  const coinsBefore = await page.getByTestId("coins").innerText();
  await page.reload();
  await ready(page);
  await expect(page.getByTestId("start")).toHaveCount(0);
  await expect(page.getByTestId("coins")).toHaveText(coinsBefore);
  await page.getByTestId("card-apply").click();
  await expect(page.getByTestId("deck-row")).toHaveCount(1); // Acme no longer offered
  await page.getByTestId("popup-close").click();

  // Clear floor 1 with a follow-up (made certain by setting the enemy to 1 HP).
  await sql`update public.game_runs set enemy_hp = 1, floor = 0, energy = 3 where user_id = ${userId} and state = 'active'`;
  await page.reload();
  await ready(page);
  expect(await hp(page)).toBe(1);
  await page.getByTestId("card-followup").click();
  await page.getByTestId("deck-row").filter({ hasText: "Lee Park" }).getByTestId("play-followup").click();
  await expect(page.getByTestId("stamp")).toContainText("DENIED");
  await expect(page.getByTestId("enemy-name")).toContainText("INTERN", { timeout: 8000 });
  await idle(page);

  // Win: CEO floor with 1 HP left.
  await sql`update public.game_runs set enemy_hp = 1, floor = 4, energy = 3 where user_id = ${userId} and state = 'active'`;
  await page.reload();
  await ready(page);
  await expect(page.getByTestId("enemy-name")).toContainText("CEO");
  await page.getByTestId("card-apply").click();
  await page.getByTestId("deck-row").filter({ hasText: "Globex" }).getByTestId("play-apply").click();
  await expect(page.getByTestId("stamp")).toContainText("YOU'RE HIRED");
  await expect(page.getByTestId("final")).toBeVisible({ timeout: 8000 });
  await shot(page, "play-hired");
  const run = await sql`select state, coins_earned from public.game_runs where user_id = ${userId} order by started_at desc limit 1`;
  expect(run[0]!.state).toBe("won");
  const prof = await sql`select coins, xp, level from public.game_profile where user_id = ${userId}`;
  expect(prof[0]!.coins).toBeGreaterThan(60);

  // The stage (which carries the scale) never got the shake class.
  const stageClasses = await page.evaluate(() => (window as unknown as { __stageClasses: string[] }).__stageClasses);
  expect(stageClasses.some((c) => c.includes("ot-shake"))).toBe(false);

  // Tower map and Your office: buy a desk item, it survives a reload.
  await page.getByTestId("tab-m").click();
  await page.getByTestId("floor-3").click();
  await expect(page.getByTestId("map")).toContainText("Recruiter");
  await shot(page, "play-map");
  await page.getByTestId("tab-o").click();
  const before = Number(await page.getByTestId("office-coins").innerText());
  await page.getByTestId("item-mug").click();
  await expect(page.getByTestId("item-mug")).toContainText("ON DESK");
  expect(Number(await page.getByTestId("office-coins").innerText())).toBe(before - 20);
  await shot(page, "play-office");
  await page.reload();
  await ready(page);
  await page.getByTestId("tab-o").click();
  await expect(page.getByTestId("item-mug")).toContainText("ON DESK");
  await expect(page.getByTestId("office-coins")).toHaveText(String(before - 20));
});

test("Calm mode, the daily Outreach cap, and Classic view", async ({ page, context }) => {
  await signIn(context, USER.email, USER.password);
  await page.goto("/play");
  await ready(page);
  await page.getByTestId("calm-toggle").click();
  await expect(page.getByTestId("play")).toHaveClass(/calm/);
  await expect.poll(async () => (await sql`select calm_mode from public.game_profile where user_id = ${userId}`)[0]?.calm_mode).toBe(true);
  await page.reload();
  await ready(page);
  await expect(page.getByTestId("play")).toHaveClass(/calm/);
  await page.getByTestId("calm-toggle").click();
  await expect(page.getByTestId("play")).not.toHaveClass(/calm/);
  await expect.poll(async () => (await sql`select calm_mode from public.game_profile where user_id = ${userId}`)[0]?.calm_mode).toBe(false);

  // Fill today's Outreach cap, then the Outreach buttons are off.
  await page.getByTestId("start-run").click();
  await expect(page.getByTestId("start")).toHaveCount(0);
  await expect.poll(async () => (await sql`select id from public.game_runs where user_id = ${userId} and state = 'active'`).length).toBe(1);
  const [r] = await sql`select id from public.game_runs where user_id = ${userId} and state = 'active'`;
  for (let i = 0; i < 5; i++) {
    await sql`insert into public.game_rewards (user_id, run_id, action_key, kind, damage, coins, xp) values (${userId}, ${r!.id}, ${"outreach:cap" + i}, 'outreach', 5, 3, 4)`;
  }
  await page.reload();
  await ready(page);
  await page.getByTestId("card-outreach").click();
  await expect(page.getByTestId("play-outreach").first()).toBeDisabled();

  // Classic view goes back to the normal app, and the real data is unchanged.
  await page.getByTestId("popup-close").click();
  await page.getByTestId("classic-view").click();
  await expect(page).toHaveURL(/\/today/);
  await page.goto("/outreach");
  await expect(page.getByTestId("outreach-item").first()).toBeVisible();
  await page.goto("/leads");
  await expect(page.getByRole("link", { name: "Play" })).toBeVisible();
});
