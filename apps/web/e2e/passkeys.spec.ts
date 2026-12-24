import { expect, test } from "@playwright/test";
import { signup } from "./signup";

test("a discoverable credential signs back in, but its ceremony cannot be replayed", async ({
  page,
}) => {
  const client = await page.context().newCDPSession(page);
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
  await page.goto("/auth");
  const finish = page.waitForRequest("**/api/finish");
  await signup(page);
  await page.getByText("I saved my codes").click();
  await expect(
    page.getByRole("button", { exact: true, name: "Sign out" })
  ).toBeVisible();
  await page.goto("/auth");
  await page.getByRole("button", { name: "I’m an agent" }).click();
  await expect(page.getByText("Copy prompt for agent")).toBeVisible();
  await page.getByRole("button", { name: "I’m human" }).click();
  await page.getByRole("link", { name: "Account settings" }).click();
  await page.waitForURL("**/me");
  const current = (await (await page.request.get("/api/me")).json()).sessions[0]
    .id;
  await page.route("**/api/me", async (route) => {
    if (
      route.request().method() === "POST" &&
      !route.request().headers()["x-hs-session"]
    ) {
      await route.fulfill({
        headers: { "X-HS-Session": current },
        status: 428,
      });
      return;
    }
    await route.continue();
  });
  await page.getByLabel("Display name").fill("Confirmed");
  const proof = page.waitForRequest(
    (r) =>
      r.url().endsWith("/api/finish") && r.postDataJSON().purpose === "reauth"
  );
  await page.getByText("Save name").click();
  await proof;
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  const after = await (await page.request.get("/api/me")).json();
  expect(after.name).toBe("Confirmed");
  expect(after.sessions).toMatchObject([{ id: current }]);
  const req = await finish;
  const result = await page.request.post(req.url(), {
    data: req.postDataJSON(),
    headers: { Origin: new URL(req.url()).origin },
  });
  expect(result.status()).toBe(400);
  await page.getByRole("button", { exact: true, name: "Sign out" }).click();
  await page.waitForURL("**/auth");
  await page.getByText("Continue").click();
  await expect(
    page.getByRole("button", { exact: true, name: "Sign out" })
  ).toBeVisible();
});

test("only one recovery request consumes a code and replacement restores sign-in", async ({
  page,
}) => {
  const client = await page.context().newCDPSession(page);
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
  await page.goto("/auth");
  await signup(page);
  const codes = (await page.getByLabel("Recovery codes").inputValue()).split(
    "\n"
  );
  expect(codes).toHaveLength(10);
  await page.setViewportSize({ height: 740, width: 320 });
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page
      .getByLabel("Recovery codes")
      .evaluate((field) => field.scrollWidth <= field.clientWidth)
  ).toBe(true);
  await page.getByText("I saved my codes").click();
  await page.getByRole("button", { exact: true, name: "Sign out" }).click();
  await page.waitForURL("**/auth");
  const attempt = () =>
    page.request.post("/api/options", {
      data: { code: codes[0], purpose: "recover" },
      headers: { Origin: new URL(page.url()).origin },
    });
  expect(
    (await Promise.all([attempt(), attempt()])).map((r) => r.status()).sort()
  ).toEqual([200, 400]);
  await page.goto("/recover");
  await page.getByLabel("Recovery code").fill(codes[1] ?? "");
  await page.getByText("Register replacement passkey").click();
  await expect(page.getByLabel("Recovery codes")).toBeVisible();
  await page.getByText("I saved my codes").click();
  await page.waitForURL("**/me");
  await expect(page.getByText("Revoke")).toBeDisabled();
});

test("a second passkey can be labeled and revoked", async ({ page }) => {
  const client = await page.context().newCDPSession(page);
  await client.send("WebAuthn.enable");
  const add = () =>
    client.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        automaticPresenceSimulation: true,
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        protocol: "ctap2",
        transport: "internal",
      },
    });
  const first = await add();
  await page.goto("/auth");
  await signup(page);
  await page.getByText("I saved my codes").click();
  await page.waitForURL("**/me");
  await expect(page.getByRole("button", { name: "Add passkey" })).toBeEnabled();
  await expect(
    page.getByText("Used for this session", { exact: false })
  ).toBeVisible();
  await page.getByLabel("New passkey name").fill("Backup");
  await client.send("WebAuthn.removeVirtualAuthenticator", first);
  await add();
  await page.getByRole("button", { name: "Add passkey" }).click();
  const labels = page.getByLabel("Passkey label");
  await expect(labels).toHaveCount(2);
  await expect(labels.last()).toHaveValue("Backup");
  await labels.last().fill("Laptop");
  const saved = page.waitForResponse(
    (r) => r.url().endsWith("/api/keys") && r.request().method() === "POST"
  );
  await page.getByText("Save", { exact: true }).last().click();
  expect((await saved).ok()).toBeTruthy();
  await page.getByText("Revoke").first().click();
  await expect(labels).toHaveCount(1);
  await expect(labels).toHaveValue("Laptop");
});

test("signup waits for confirmation of the typed username", async ({
  page,
}) => {
  const lookups: string[] = [];
  page.on("request", (request) => {
    if (
      request.url().endsWith("/api/options") &&
      request.postDataJSON().username
    ) {
      lookups.push(request.postDataJSON().username);
    }
  });
  await page.goto("/auth");
  const input = page.getByLabel("Username", { exact: true });
  await expect(input).toHaveValue("");
  await expect(page.getByRole("button", { name: "Generate" })).toHaveCount(0);
  await input.fill("wrong name");
  await page.getByText("Continue").click();
  await expect(page.getByRole("alert")).toContainText("3–32");
  await input.fill("Blue-Wren");
  await page.getByText("Continue").click();
  await expect(page.getByText("blue-wren", { exact: true })).toBeVisible();
  expect(lookups).toEqual(["Blue-Wren"]);
  await page.getByText("Back", { exact: true }).click();
  await expect(input).toHaveValue("Blue-Wren");
  expect(await (await page.request.get("/api/session")).json()).toEqual({
    active: false,
  });
});

test("a username can only sign in with its own passkey", async ({ page }) => {
  const client = await page.context().newCDPSession(page);
  await client.send("WebAuthn.enable");
  const add = () =>
    client.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        automaticPresenceSimulation: true,
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        protocol: "ctap2",
        transport: "internal",
      },
    });
  const first = await add();
  async function newAccount() {
    const name = await signup(page);
    await page.getByText("I saved my codes").click();
    await page.getByRole("button", { exact: true, name: "Sign out" }).click();
    await page.waitForURL("**/auth");
    return name;
  }
  await page.goto("/auth");
  const a = await newAccount();
  await client.send("WebAuthn.removeVirtualAuthenticator", first);
  await add();
  const b = await newAccount();
  const input = page.getByLabel("Username", { exact: true });
  await input.fill(a);
  await page.getByText("Continue").click();
  await expect(page.getByRole("alert")).toContainText("matching passkey");
  await expect(page.getByText("Create passkey")).toHaveCount(0);
  expect(await (await page.request.get("/api/session")).json()).toEqual({
    active: false,
  });
  await input.fill(b.toUpperCase());
  await page.getByText("Continue").click();
  await expect(page.getByText(b, { exact: true })).toBeVisible();
});

test("two pending registrations cannot claim the same username", async ({
  browser,
}) => {
  const name = crypto.randomUUID().slice(0, 16);
  async function prepare() {
    const page = await browser.newPage();
    const client = await page.context().newCDPSession(page);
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
    await page.goto("/auth");
    await page.getByLabel("Username", { exact: true }).fill(name);
    await page.getByText("Continue").click();
    await expect(page.getByText("Create passkey")).toBeVisible();
    return page;
  }
  const [a, b] = await Promise.all([prepare(), prepare()]);
  try {
    await a.getByText("Create passkey").click();
    await expect(a.getByLabel("Recovery codes")).toBeVisible();
    await b.getByText("Create passkey").click();
    await expect(b.getByRole("alert")).toContainText("just taken");
    expect(await (await b.request.get("/api/session")).json()).toEqual({
      active: false,
    });
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});
