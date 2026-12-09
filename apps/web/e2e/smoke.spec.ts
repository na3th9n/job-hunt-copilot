import { expect, test } from "@playwright/test";
import { signIn } from "./auth";
import { E2E_USERS } from "./global-setup";

test("signed-out visitors are sent to sign-in", async ({ page }) => {
  await page.goto("/runs");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
});

test("an allow-listed user sees the app shell and every page loads", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/");
  await expect(page).toHaveURL(/\/leads$/);
  await expect(page.getByTestId("user-name")).toHaveText("E2E Allowed User");
  for (const name of ["Leads", "Applications", "Outreach", "Runs", "Settings"]) {
    await page.getByRole("link", { name }).click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  }
});

test("the Runs page connects to live updates", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/runs");
  await expect(page.getByTestId("live-status")).toHaveText("● Live", { timeout: 15_000 });
});

test("a signed-in user who isn't on the allow-list is refused", async ({ page, context }) => {
  await signIn(context, E2E_USERS.outsider.email, E2E_USERS.outsider.password);
  await page.goto("/leads");
  await expect(page).toHaveURL(/\/not-invited$/);
  await expect(page.getByRole("heading", { name: /not invited/i })).toBeVisible();
});

test("sign out returns to the sign-in page", async ({ page, context }) => {
  await signIn(context, E2E_USERS.allowed.email, E2E_USERS.allowed.password);
  await page.goto("/leads");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/leads");
  await expect(page).toHaveURL(/\/login$/);
});
