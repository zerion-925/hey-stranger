import { expect, test } from "@playwright/test";

test("the sign-in switcher replaces the actions and keeps focus", async ({
  page,
}) => {
  await page.goto("/");
  const human = page.getByRole("button", { name: "I’m human" });
  const agent = page.getByRole("button", { name: "I’m an agent" });
  const tagline = page.getByText(
    "An identity provider that doesn’t need to know your identity.",
    { exact: true }
  );
  await expect(tagline).toBeVisible();
  await expect(human).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: "Copy prompt for agent" })
  ).toHaveCount(0);
  await agent.focus();
  await page.keyboard.press("Space");
  await expect(agent).toBeFocused();
  await expect(agent).toHaveAttribute("aria-pressed", "true");
  await expect(tagline).toBeHidden();
  await expect(page.getByText("Sign in with a passkey")).toBeHidden();
  await expect(
    page.getByRole("heading", { name: "Hey, agent." })
  ).toBeVisible();
  await human.click();
  await expect(tagline).toBeVisible();
  await expect(page.getByText("Sign in with a passkey")).toBeVisible();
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
  await expect(page.locator(".intro img")).toBeVisible();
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
    "/docs"
  );
  await expect(
    page.getByRole("button", { name: "Sign in with a passkey" })
  ).toBeVisible();
  await page.getByText("Use a recovery code").click();
  await expect(page.getByLabel("Recovery code")).toBeVisible();
  await expect(page.getByText("Create an account")).toHaveCount(0);
  await expect(page.getByText("Register replacement passkey")).toBeDisabled();
  await page.getByRole("link", { name: "Back to sign in" }).click();
  await expect(page.getByText("Create an account")).toBeVisible();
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
  await page.getByText("I’m an agent").click();
  const copy = page.locator(".agent-actions button");
  await copy.click();
  await expect(copy).toContainText("Copied");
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
