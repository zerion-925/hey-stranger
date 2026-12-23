import { expect, test } from "@playwright/test";

test("read the guides without scripts or a session", async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    javaScriptEnabled: false,
    viewport: { height: 740, width: 360 },
  });
  await page.goto("/docs");
  await expect(
    page.getByRole("heading", { name: "Add passkey sign-in" })
  ).toBeVisible();
  const links = page
    .getByRole("navigation", { name: "Documentation" })
    .getByRole("link");
  await expect(links).toHaveCount(8);
  await Promise.all(
    (await links.all()).map(async (link) => {
      const url = await link.getAttribute("href");
      const response = await page.request.get(url ?? "");
      expect(response.status()).toBe(200);
      expect(await response.text()).toContain("<article>");
    })
  );
  await page.getByRole("link", { exact: true, name: "React" }).first().click();
  await page.waitForLoadState("load");
  await expect(page.locator("main")).toHaveCSS("display", "grid");
  await expect(page.locator("pre")).toContainText("useStranger");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(360);
  await page.close();
});

test("follow the homepage guide to server verification", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { exact: true, name: "Docs" }).click();
  await page.getByRole("link", { name: "Verify the identity token" }).click();
  await expect(page.locator("article")).toContainText("createStrangerVerifier");
  await page
    .getByRole("link", { exact: false, name: "Sign in" })
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "Sign in with a passkey" })
  ).toBeVisible();
});
