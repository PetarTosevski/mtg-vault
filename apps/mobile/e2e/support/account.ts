import { expect, type Page } from "@playwright/test";

/** The local backend in test mode (`pnpm e2e` puts its values in the environment). */
function testBackend(): { siteUrl: string; secret: string } {
  const siteUrl = process.env.CONVEX_SITE_URL;
  const secret = process.env.TEST_SIGN_IN_SECRET;
  if (!siteUrl || !secret)
    throw new Error("Run the e2e tests with pnpm e2e (it sets up the test backend).");
  return { siteUrl, secret };
}

/** A new account for one test: nothing else ever signs in with it. */
export const newEmail = () => `e2e-${crypto.randomUUID()}@example.test`;

/** The newest code the backend stored for `email` (test mode: codes are not emailed), or "". */
async function latestCode(page: Page, email: string): Promise<string> {
  const { siteUrl, secret } = testBackend();
  const res = await page.request.get(`${siteUrl}/test/code`, { params: { email, secret } });
  return res.ok() ? ((await res.json()) as { code: string }).code : "";
}

/** Waits for a code newer than `previous`: an address that signed in before already has an old one. */
async function newCode(page: Page, email: string, previous: string): Promise<string> {
  let code = "";
  await expect
    .poll(async () => {
      code = await latestCode(page, email);
      return code !== previous && /^\d{6}$/.test(code);
    })
    .toBe(true);
  return code;
}

/** Signs in through the real sign-in screen with an emailed code, and waits for the vault. */
export async function signIn(page: Page, email: string) {
  await page.goto("/");
  await page.getByLabel("Email").fill(email, { timeout: 15_000 });
  const previous = await latestCode(page, email);
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("Code").fill(await newCode(page, email, previous));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByLabel(/^Unfiled: \d+ cards?$/)).toBeVisible({ timeout: 15_000 });
}

/**
 * Has the test backend record the fixture card list's prices as of `day`, each
 * raised by `plus` cents, for every card someone owns or wishes for (tracer PH1).
 */
export async function recordPrices(page: Page, day: string, plus = 0): Promise<void> {
  const { siteUrl, secret } = testBackend();
  const res = await page.request.get(`${siteUrl}/test/prices`, {
    params: { secret, day, plus: String(plus) },
  });
  expect(res.ok()).toBe(true);
}
