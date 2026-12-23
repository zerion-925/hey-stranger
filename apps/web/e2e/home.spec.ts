import { once } from "node:events";
import { createServer } from "node:http";
import { createStrangerVerifier } from "@hey-stranger/auth/server";
import { expect, test } from "@playwright/test";

test("the sign-in switcher replaces the actions and keeps focus", async ({
  page,
}) => {
  await page.goto("/auth");
  const human = page.getByRole("button", { name: "I’m human" });
  const agent = page.getByRole("button", { name: "I’m an agent" });
  const tagline = page.getByText(
    "An identity provider that doesn’t need to know your identity.",
    { exact: true }
  );
  await expect(tagline).toHaveCount(0);
  await expect(human).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: "Copy prompt for agent" })
  ).toHaveCount(0);
  await agent.focus();
  await page.keyboard.press("Space");
  await expect(agent).toBeFocused();
  await expect(agent).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("header nav a:visible")).toHaveCount(0);
  await expect(page.getByText("Sign in with a passkey")).toBeHidden();
  await expect(
    page.getByRole("heading", { name: "Hey, agent." })
  ).toBeVisible();
  await human.click();
  await expect(page.getByText("Sign in with a passkey")).toBeVisible();
});

test("fits a narrow screen and remembers the chosen theme", async ({
  page,
}) => {
  await page.setViewportSize({ height: 740, width: 360 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/auth");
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
  await expect(nav.locator("a svg:visible")).toHaveCount(3);
  await expect(nav.locator("a")).toHaveText(["", "", ""], {
    useInnerText: true,
  });
  await expect(nav.getByRole("link", { name: "Account" })).toBeInViewport({
    ratio: 1,
  });
  await expect(page.locator("h1")).toHaveText(
    "An identity provider that doesn’t need to know your identity."
  );
  await expect(page.getByText("Create an account")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Get started" })).toHaveAttribute(
    "href",
    "/docs"
  );
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(320);
  await nav.getByRole("link", { name: "Account" }).click();
  await expect(page).toHaveURL("/auth");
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
  await page.goto("/auth?private=ignored#secret");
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
  await expect(page.locator('a[href^="/docs"]:visible')).toHaveCount(0);
});

test("the homepage example signs in from a separate app origin", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  const issuer = new URL(page.url()).origin;
  const steps = page.getByRole("region", { name: "Integration examples" });
  await expect(
    steps.getByRole("link", { name: "Hosted script" })
  ).toHaveAttribute("href", "/hey-stranger.js");
  await expect(steps.locator("details[open]")).toHaveCount(1);
  await expect(steps.locator("code span").first()).toBeVisible();
  await expect(steps.locator("code")).toHaveCount(3);
  const [login, callback, server] = await steps
    .locator("code")
    .allTextContents();
  await steps.getByRole("button").first().click();
  await expect(steps.getByText("Copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(login);
  await steps.getByText("Handle /auth/callback").click();
  await expect(steps.locator("code").first()).toBeHidden();
  await expect(steps.locator("code").nth(1)).toBeVisible();
  await steps.getByText("Verify the token on your server").click();
  await expect(steps.locator("code").last()).toBeVisible();
  await expect(steps.locator("details[open]")).toHaveCount(1);
  const markdown = await (await page.request.get("/index.md")).text();
  for (const snippet of [login, callback, server]) {
    expect(markdown).toContain(snippet);
  }
  expect(server).toContain("createStrangerVerifier");
  const client = await context.newCDPSession(page);
  await client.send("WebAuthn.enable");
  await client.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      automaticPresenceSimulation: true,
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      protocol: "ctap2",
      transport: "internal",
    },
  });
  let accept = false;
  const app = createServer((req, res) => {
    if (req.url === "/api/session") {
      res.writeHead(accept ? 204 : 401).end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(req.url === "/" ? login : callback);
  });
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  try {
    const address = app.address();
    if (!address || typeof address === "string") {
      throw new Error("Missing test app address");
    }
    const appOrigin = `http://127.0.0.1:${address.port}`;
    await page.goto(appOrigin);
    await page.getByRole("button", { exact: true, name: "Sign in" }).click();
    await page.getByText("Create an account").click();
    await page.getByText("I saved my codes").click();
    await page.getByText("Deny", { exact: true }).click();
    const retry = page.getByRole("link", { name: "Sign-in failed. Try again" });
    await retry.click();
    await page.getByRole("button", { exact: true, name: "Sign in" }).click();
    await page.getByText("Allow", { exact: true }).click();
    await retry.click();
    accept = true;
    const session = page.waitForRequest(`${appOrigin}/api/session`);
    await page.getByRole("button", { exact: true, name: "Sign in" }).click();
    const request = await session;
    await expect(
      page.getByRole("button", { exact: true, name: "Sign in" })
    ).toBeVisible();
    expect(request.method()).toBe("POST");
    const token =
      request.headers().authorization?.slice("Bearer ".length) ?? "";
    const verify = createStrangerVerifier({ appOrigin, issuer });
    expect((await verify(token)).userId).toBeTruthy();
  } finally {
    app.close();
  }
});
