import { Hono } from "hono";
import { parseAccept } from "hono/utils/accept";
import { agents, docs, integration, introduction, repository } from "../site";
import type { App, Ctx } from "./common";
import { pages } from "./guides";

const home = {
  path: "/",
  source: [
    "# hey stranger",
    introduction.summary,
    `## ${introduction.headline}`,
    introduction.explanation,
    `## ${agents.headline}`,
    agents.description,
    "[Set up the agent skill](/docs/agents.md)",
    `## ${integration.headline}`,
    integration.description,
    ["```tsx", integration.example, "```"].join("\n"),
    integration.note,
    `[Read the docs](${docs}) · [GitHub](${repository})\n`,
  ].join("\n\n"),
  title: "Home",
};
const publicPages = [home, ...pages].map((page) => ({
  ...page,
  markdown: page.path === "/" ? "/index.md" : `${page.path}.md`,
}));
const index = [
  "# hey stranger",
  "",
  `> ${introduction.summary}`,
  "",
  "Verify identity tokens on the server. Apps control their own permissions and sessions.",
  "",
  "## Pages",
  ...publicPages.map((page) => `- [${page.title}](${page.markdown})`),
  "",
].join("\n");
const full = `${publicPages.map((page) => page.source.trim()).join("\n\n---\n\n")}\n`;
function prefersMarkdown(accept: string) {
  const types = parseAccept(accept.toLowerCase());
  const markdown = types.find((item) => item.type === "text/markdown");
  const html =
    types.find((item) => item.type === "text/html") ??
    types.find((item) => item.type === "text/*") ??
    types.find((item) => item.type === "*/*");
  return markdown && markdown.q > 0 && markdown.q >= (html?.q ?? 0);
}
function serveMarkdown(c: Ctx, source: string) {
  return c.body(source, 200, {
    "Content-Type": "text/markdown; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
}

export const publicSite = new Hono<App>();
publicSite.get("/llms.txt", (c) => c.text(index));
publicSite.get("/llms-full.txt", (c) => c.text(full));
publicSite.get("/robots.txt", (c) =>
  c.text(`User-agent: *\nAllow: /\nSitemap: ${c.env.ISSUER}/sitemap.xml\n`)
);
publicSite.get("/sitemap.xml", (c) => {
  const urls = publicPages
    .map((page) => `<url><loc>${c.env.ISSUER}${page.path}</loc></url>`)
    .join("\n");
  return c.body(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`,
    200,
    { "Content-Type": "application/xml; charset=utf-8" }
  );
});
publicSite.get("*", async (c, next) => {
  const { path } = c.req;
  if (path.endsWith(".md")) {
    const page = publicPages.find((item) => item.markdown === path);
    return page ? serveMarkdown(c, page.source) : c.notFound();
  }
  const page = publicPages.find((item) => item.path === path);
  if (!page) {
    return next();
  }
  if (prefersMarkdown(c.req.header("accept") ?? "")) {
    c.res = serveMarkdown(c, page.source);
  } else {
    await next();
  }
  c.header("Vary", "Accept", { append: true });
  c.header(
    "Link",
    `<${page.markdown}>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby"`
  );
});
