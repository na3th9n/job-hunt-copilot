/**
 * Milestone 8: queue a lead for outreach → the user's AI saves contacts and
 * drafts through the import link → the Outreach page shows them → Copy draft →
 * mark sent → a follow-up date appears. Own test user, made-up data.
 */
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { signIn } from "./auth";
import { localSupabase } from "./local-env.mjs";

const USER = { email: "e2e-m8@test.local", password: "e2e-password-m8" };
const local = localSupabase();
const admin = createClient(local.url, local.secretKey, { auth: { persistSession: false } });
let userId = "";
let importKey = "";
let leadId = "";

async function reset() {
  for (const t of ["queue_items", "outreach", "contacts", "leads", "import_keys"]) await admin.from(t).delete().eq("user_id", userId);
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const { data: list } = await admin.auth.admin.listUsers();
  const found = list.users.find((u) => u.email === USER.email);
  if (found) userId = found.id;
  else {
    const { data, error } = await admin.auth.admin.createUser({ email: USER.email, password: USER.password, email_confirm: true, user_metadata: { full_name: "E2E Outreach" } });
    if (error) throw error;
    userId = data.user.id;
  }
  const sql = postgres(local.dbUrl, { max: 1 });
  await sql`insert into public.allow_list (email) values (${USER.email}) on conflict do nothing`;
  await reset();
  importKey = await sql.begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: "authenticated", aud: "authenticated" })}, true)`;
    await tx.unsafe("set local role authenticated");
    return (await tx`select public.create_import_key('e2e m8') as k`)[0]!.k as string;
  });
  const [lead] = await sql`
    insert into public.leads (user_id, company_name, role_title, location, source, status, dedupe_key)
    values (${userId}, 'Zentrix Labs', 'Software Engineer, New Grad', 'Toronto, ON', 'manual', 'not_applied', 'zentrix labs|software engineer new grad')
    returning id`;
  leadId = lead!.id as string;
  await sql.end();
});
test.afterAll(reset);

const ready = (page: Page, testId: string) => expect(page.locator(`[data-testid="${testId}"][data-hydrated]`).first()).toBeVisible();

test("queue a lead, AI saves contacts + drafts, copy, mark sent, follow-up date appears", async ({ page, context, request }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(context, USER.email, USER.password);

  // 1. Queue the lead from the lead panel.
  await page.goto("/leads");
  await page.getByTestId("row").filter({ hasText: "Zentrix Labs" }).click();
  await ready(page, "outreach-buttons");
  await page.getByTestId("draft-outreach").click();
  await expect(page.getByTestId("outreach-queue-state")).toHaveAttribute("data-status", "open");
  // A second click is refused: the button now says Queued.
  await expect(page.getByTestId("draft-outreach")).toBeDisabled();

  // 2. The user's AI: take the item, save a contact (with source) and drafts, finish the item.
  const post = (calls: unknown[]) => request.post("/api/import", { headers: { Authorization: `Bearer ${importKey}` }, data: { calls } });
  const q = await (await post([{ tool: "get_queue", input: { kinds: ["outreach"] } }])).json();
  const item = q.results[0].result.items[0];
  expect(item.lead.company_name).toBe("Zentrix Labs");

  const noSource = await post([{ tool: "save_contacts", input: { contacts: [{ company: "Zentrix Labs", name: "Robin Testperson", contactType: "founder" }] } }]);
  expect(noSource.status()).toBe(207);

  const saved = await (
    await post([
      {
        tool: "save_contacts",
        input: {
          contacts: [
            {
              company: "Zentrix Labs",
              name: "Robin Testperson",
              title: "Co-founder & CTO",
              contactType: "founder",
              sourceUrl: "https://www.ycombinator.com/companies/zentrix-labs-example",
              linkedinUrl: "https://www.linkedin.com/in/robin-testperson-example",
              leadId,
            },
          ],
        },
      },
    ])
  ).json();
  const contactId = saved.results[0].result.contacts[0].id;
  const note = "Hi Robin, I loved Zentrix's take on test tooling. I built a CLI used by 2k devs and would love to chat about the new-grad role.";
  const drafts = await post([
    { tool: "save_outreach_drafts", input: { drafts: [{ contactId, leadId, channel: "linkedin", connectionNote: note, followUpMessage: "Thanks for connecting, Robin!" }] } },
    { tool: "finish_queue_item", input: { id: item.id, status: "done", note: "1 contact, 1 draft" } },
  ]);
  expect(drafts.status()).toBe(200);

  // 3. The Outreach page shows the queue item, the contact (unconfirmed, with source) and the draft.
  await page.goto("/outreach");
  await ready(page, "outreach-view");
  await expect(page.getByTestId("queue-item").first()).toHaveAttribute("data-status", "done");
  const card = page.getByTestId("contact-card").filter({ hasText: "Robin Testperson" });
  await expect(card).toHaveAttribute("data-confirmed", "false");
  await expect(card.getByTestId("contact-source")).toHaveAttribute("href", /ycombinator\.com/);
  await expect(card.getByTestId("open-linkedin")).toHaveAttribute("href", /linkedin\.com\/in\//);
  await expect(card.getByTestId("unconfirmed-warning")).toBeVisible();
  await expect(card.getByTestId("char-count")).toHaveText(`${note.length} / 300`);

  await card.getByTestId("confirm-contact").click();
  await expect(card).toHaveAttribute("data-confirmed", "true");

  // 4. Copy draft puts the note on the clipboard.
  await card.getByTestId("draft-note").getByTestId("copy-draft").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(note);

  // 5. Mark sent → date sent + follow-up date appear, and they stick after a reload.
  await card.getByTestId("mark-sent").click();
  await expect(card.getByTestId("outreach-item")).toHaveAttribute("data-status", "sent");
  await expect(card.getByTestId("follow-up-due")).toContainText(/\d{4}-\d{2}-\d{2}/);
  await page.reload();
  await ready(page, "outreach-view");
  const after = page.getByTestId("contact-card").filter({ hasText: "Robin Testperson" });
  await expect(after.getByTestId("date-sent")).toBeVisible();
  await expect(after.getByTestId("follow-up-due")).toBeVisible();
  await page.screenshot({ path: "test-results/m8-outreach.png", fullPage: true });
});
