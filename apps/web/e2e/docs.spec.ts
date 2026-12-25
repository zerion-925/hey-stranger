import { readFileSync } from "node:fs";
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
  await expect(links).toHaveCount(9);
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
  await expect(page.locator("pre.shiki").first()).toContainText("useStranger");
  await expect(
    page.locator("pre.shiki code span[style]").first()
  ).toBeVisible();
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
    .getByRole("link", { exact: false, name: "hey stranger" })
    .first()
    .click();
  await expect(page.getByRole("link", { name: "Get started" })).toBeVisible();
});

test("copy the current guide as Markdown", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/docs/server");
  const raw = await (await page.request.get("/docs/server.md")).text();
  await page.getByRole("button", { name: "Copy as Markdown" }).click();
  await expect(page.getByText("Copied", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(raw);
});

const markdownLink = /\]\((?<path>\/[^)]+\.md)\)/gu;
test("each indexed page serves the same Markdown by URL and content negotiation", async ({
  request,
  page,
  baseURL,
}) => {
  const index = await (await request.get("/llms.txt")).text();
  const full = await (await request.get("/llms-full.txt")).text();
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(await (await request.get("/robots.txt")).text()).toContain(
    `${baseURL}/sitemap.xml`
  );
  const links = Array.from(index.matchAll(markdownLink), (m) => m[1] ?? "");
  await page.goto("/docs");
  const guides = await page
    .getByRole("navigation", { name: "Documentation" })
    .getByRole("link")
    .evaluateAll((items) =>
      items.map((item) => `${item.getAttribute("href")}.md`)
    );
  expect(links.shift()).toBe("/skill.md");
  expect(links).toEqual([
    "/index.md",
    ...guides,
    "/privacy.md",
    "/terms.md",
    "/guidelines.md",
  ]);
  await Promise.all(
    links.map(async (url) => {
      const path = url === "/index.md" ? "/" : url.slice(0, -3);
      const direct = await request.get(url);
      const negotiated = await request.get(path, {
        headers: { Accept: "text/markdown" },
      });
      const html = await request.get(path, {
        headers: { Accept: "text/html, text/markdown;q=0.5" },
      });
      expect(direct.headers()["content-type"]).toContain("text/markdown");
      expect(negotiated.headers()["content-type"]).toContain("text/markdown");
      expect(negotiated.headers().vary).toContain("Accept");
      expect(html.headers()["content-type"]).toContain("text/html");
      expect(html.headers().vary).toContain("Accept");
      expect(html.headers().link).toContain(`<${url}>`);
      const source = await direct.text();
      expect(source.startsWith("# ")).toBe(true);
      expect(await negotiated.text()).toBe(source);
      expect(full).toContain(source.trim());
      expect(sitemap).toContain(`<loc>${baseURL}${path}</loc>`);
    })
  );
  for (const path of [
    "/auth",
    "/me",
    "/recover",
    "/authorize",
    "/claim",
    "/docs/missing",
    "/private",
  ]) {
    expect(index).not.toContain(`(${path}.md)`);
    expect(sitemap).not.toContain(`<loc>${baseURL}${path}</loc>`);
  }
  await Promise.all(
    [
      "/auth.md",
      "/me.md",
      "/recover.md",
      "/authorize.md",
      "/claim.md",
      "/docs/missing.md",
      "/private.md",
    ].map(async (path) => {
      expect((await request.get(path)).status()).toBe(404);
    })
  );
});

test("discovery serves the reviewed skill and public API from this deployment", async ({
  baseURL,
  request,
}) => {
  const root = "/.well-known/skills";
  const index = await (await request.get(`${root}/index.json`)).json();
  expect(await (await request.get(`${root}/`)).json()).toEqual(index);
  expect(index.skills).toMatchObject([
    { files: ["SKILL.md", "scripts/agent.mjs"], name: "hey-stranger" },
  ]);
  await Promise.all(
    ["SKILL.md", "scripts/agent.mjs"].map(async (file) => {
      const expected = readFileSync(
        `../../skills/hey-stranger/${file}`,
        "utf8"
      );
      const direct = await request.get(
        file === "SKILL.md" ? "/skill.md" : `/${file}`
      );
      expect(await direct.text()).toBe(expected);
      expect(direct.headers()["content-type"]).toContain(
        file === "SKILL.md" ? "text/markdown" : "text/javascript"
      );
      expect(
        await (await request.get(`${root}/hey-stranger/${file}`)).text()
      ).toBe(expected);
      if (file === "SKILL.md") {
        expect(await (await request.get("/llms-full.txt")).text()).toContain(
          expected
        );
      }
    })
  );
  expect(
    (await request.get(`${root}/hey-stranger/private.json`)).status()
  ).toBe(404);
  const spec = await (await request.get("/openapi.json")).json();
  expect(spec.servers).toEqual([{ url: baseURL }]);
  expect(spec.paths["/agent/prove"].post.description).toContain(
    `${baseURL}/agent/prove`
  );
  expect(Object.keys(spec.paths).sort()).toEqual([
    "/.well-known/jwks.json",
    "/.well-known/openid-configuration",
    "/agent/challenge",
    "/agent/prove",
    "/authorize",
    "/session/check",
    "/token",
  ]);
});

test("mobile guides and policies share the homepage header and theme", async ({
  page,
}) => {
  await page.setViewportSize({ height: 740, width: 360 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.getByRole("button", { name: "Use dark theme" }).click();
  const header = await page.locator("header").innerHTML();
  await page.getByRole("link", { exact: true, name: "Docs" }).click();
  await page.getByRole("button", { name: "Guides" }).click();
  await page
    .getByRole("navigation", { name: "Documentation" })
    .getByRole("link", { name: "React" })
    .click();
  await expect(
    page.getByRole("heading", { exact: true, name: "React" })
  ).toBeVisible();
  expect(await page.locator("header").innerHTML()).toBe(header);
  async function checkPolicy(title: string) {
    await page
      .getByRole("navigation", { name: "Policies" })
      .getByText(title, { exact: true })
      .click();
    await expect(page.locator("article h1")).toContainText(title);
    await expect(
      page.getByRole("button", { name: "Use light theme" })
    ).toBeVisible();
    expect(await page.locator("header").innerHTML()).toBe(header);
  }
  await checkPolicy("Privacy");
  await checkPolicy("Terms");
  await checkPolicy("Acceptable use");
});

test("discovery describes this provider and its public keys", async ({
  page,
  request,
  baseURL,
}) => {
  const response = await request.get("/.well-known/openid-configuration", {
    headers: { Origin: "https://app.example" },
  });
  expect(response.headers()["access-control-allow-origin"]).toBe("*");
  const metadata = await response.json();
  expect(metadata).toEqual({
    authorization_endpoint: `${baseURL}/authorize`,
    claims_supported: [
      "iss",
      "sub",
      "aud",
      "iat",
      "exp",
      "jti",
      "grant",
      "name",
      "act",
    ],
    code_challenge_methods_supported: ["S256"],
    grant_types_supported: ["authorization_code"],
    id_token_signing_alg_values_supported: ["ES256"],
    issuer: baseURL,
    jwks_uri: `${baseURL}/.well-known/jwks.json`,
    response_types_supported: ["code"],
    subject_types_supported: ["pairwise"],
    token_endpoint: `${baseURL}/token`,
    token_endpoint_auth_methods_supported: ["none"],
  });
  await page.goto("/docs");
  const [direct] = await Promise.all([
    page.waitForResponse(`${baseURL}/.well-known/openid-configuration`),
    page.getByRole("link", { exact: true, name: "Discovery" }).click(),
  ]);
  expect(await direct.json()).toEqual(metadata);
  const slash = await page.goto("/.well-known/openid-configuration/");
  expect(await slash?.json()).toEqual(metadata);
  const { keys } = await (await request.get(metadata.jwks_uri)).json();
  expect(keys[0].alg).toBe(metadata.id_token_signing_alg_values_supported[0]);
});
