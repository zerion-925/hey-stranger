import { expect, test } from "@playwright/test";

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
  await page.goto("/");
  const finish = page.waitForRequest("**/api/finish");
  await page.getByText("Create an account").click();
  await expect(page.getByText("Sign out")).toBeVisible();
  const req = await finish;
  const result = await page.request.post(req.url(), {
    data: req.postDataJSON(),
    headers: { Origin: new URL(req.url()).origin },
  });
  expect(result.status()).toBe(400);
  await page.getByText("Sign out").click();
  await page.getByText("Sign in with a passkey").click();
  await expect(page.getByText("Sign out")).toBeVisible();
});
