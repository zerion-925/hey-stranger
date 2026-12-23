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

test("developer links and passkey access fit on mobile", async ({ page }) => {
  await page.setViewportSize({ height: 740, width: 320 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "GitHub" })).toHaveAttribute(
    "href",
    "https://github.com/zerion-925/hey-stranger"
  );
  await expect(nav.getByRole("link", { name: "Docs" })).toHaveAttribute(
    "href",
    (await page
      .getByRole("link", { name: "Read the docs" })
      .getAttribute("href")) ?? ""
  );
  await expect(
    page.getByRole("button", { name: "Sign in with a passkey" })
  ).toBeVisible();
  await page.getByText("Recover account").click();
  await expect(page.getByLabel("Recovery code")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(320);
});

test("the agent prompt uses this issuer and supports manual copying", async ({
  page,
  context,
  baseURL,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/?private=ignored#secret");
  const copy = page.getByRole("button", { name: "Copy prompt for agent" });
  await copy.click();
  await expect(page.getByRole("status")).toContainText("Copied");
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain(
    "npx skills add zerion-925/hey-stranger --skill hey-stranger -g"
  );
  expect(text).toContain(`Use ${baseURL} as the issuer`);
  expect(text).not.toContain("secret");
  expect(text).not.toContain("private=");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  await copy.click();
  await expect(page.getByLabel("Agent prompt")).toHaveValue(text);
  await page.getByRole("link", { name: "How agent sign-in works" }).click();
  await expect(page).toHaveURL(`${baseURL}/docs/agents`);
});
