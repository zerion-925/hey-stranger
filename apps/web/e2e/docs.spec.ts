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
  expect(links).toEqual(["/index.md", ...guides]);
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
