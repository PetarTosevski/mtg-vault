import { expect, test } from "@playwright/test";
import { newEmail, signIn } from "./support/account.ts";
import { expectUnfiled, go } from "./support/app.ts";

test("a press counts when the screen shifts under the pointer, and not when the pointer leaves (mtg-e3t.27)", async ({
  page,
}) => {
  await signIn(page, newEmail());
  await go(page, "Add cards");
  await page.getByLabel("Search cards").fill("Sol Ring");
  const add = page.getByRole("button", { name: "Add Sol Ring (CMM) to Unfiled" });
  const before = await add.boundingBox();
  await add.hover();
  await page.mouse.down();
  // Something arriving above pushes the button away from the pointer.
  await page
    .getByRole("heading", { name: "Add cards" })
    .evaluate((heading) => (heading.style.marginTop = "80px"));
  const after = await add.boundingBox();
  expect(after?.y).not.toBe(before?.y);
  await page.mouse.up();
  await expectUnfiled(page, 1);

  // Moving off the button before letting go still takes a press back.
  await add.hover();
  await page.mouse.down();
  await page.mouse.move(5, 5);
  await page.mouse.up();
  await add.click();
  await expectUnfiled(page, 2);
});
