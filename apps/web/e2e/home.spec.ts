import { expect, test } from "@playwright/test";

test("shows the provider explanation and returns to the introduction", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "hey stranger" })
  ).toBeVisible();
  await page.getByRole("button", { name: "how it works" }).click();
  await expect(page.getByText("each app gets a different ID.")).toBeVisible();
  await page.getByRole("button", { name: "back" }).click();
  await expect(page.getByText("sign in without a username.")).toBeVisible();
});

test("fits a narrow screen and remembers the chosen theme", async ({
  page,
}) => {
  await page.setViewportSize({ height: 740, width: 360 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Use light theme" }).click();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Use dark theme" })
  ).toBeVisible();
  await expect(page.locator(".signal-art img").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(360);
});
