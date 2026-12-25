import { Hono } from "hono";
import { parseAccept } from "hono/utils/accept";
import skill from "../../../../skills/hey-stranger/SKILL.md?raw";
import helper from "../../../../skills/hey-stranger/scripts/agent.mjs?raw";
import { docs, introduction, quickstart, repository } from "../site";
import type { App, Ctx } from "./common";
import { pages, policies } from "./guides";
import { openApi } from "./openapi";
import retireWorker from "./retire-worker.js?raw";

const home = {
  path: "/",
  source: [
    "# hey stranger",
    introduction.summary,
    introduction.explanation,
    "[JavaScript](/docs/javascript.md) · [React](/docs/react.md) · [Server verification](/docs/server.md)",
    "[Set up the agent skill](/docs/agents.md)",
    `[Read the docs](${docs}) · [GitHub](${repository})\n`,
  ].join("\n\n"),
  title: "Home",
};
const publicPages = [home, ...pages, ...policies].map((page) => ({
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
  "## Agent setup",
  "- [Install the skill](/skill.md)",
  "- [Skill files](/.well-known/skills/index.json)",
  "- [Public API](/openapi.json)",
  "- [Provider discovery](/.well-known/openid-configuration)",
  "",
  "## Pages",
  ...publicPages.map((page) => `- [${page.title}](${page.markdown})`),
  "",
].join("\n");
function sourceFor(page: (typeof publicPages)[number], issuer: string) {
  if (page.path !== "/") {
    return page.source;
  }
  const examples = quickstart(issuer).map(({ label, lang, code }) =>
    [`## ${label}`, "", "```".concat(lang), code, "```"].join("\n")
  );
  return [page.source, ...examples].join("\n\n");
}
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
// Only the hosted domain previously served a root service worker.
publicSite.get("/sw.js", (c, next) => {
  if (new URL(c.req.url).origin !== c.env.ISSUER) {
    return c.notFound();
  }
  if (c.env.ISSUER !== "https://hey-stranger.xyz") {
    return next();
  }
  return c.body(retireWorker, 200, {
    "Cache-Control": "no-store",
    "Content-Type": "text/javascript; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  });
});
const skillRoot = "/.well-known/skills";
const bundle = `${skillRoot}/hey-stranger`;
publicSite.get("/openapi.json", (c) => c.json(openApi(c.env.ISSUER)));
publicSite.on("GET", [`${skillRoot}/`, `${skillRoot}/index.json`], (c) =>
  c.json({
    skills: [
      {
        description:
          "Create an independent agent, claim it and sign in to supported apps.",
        files: ["SKILL.md", "scripts/agent.mjs"],
        name: "hey-stranger",
      },
    ],
  })
);
publicSite.on("GET", ["/skill.md", `${bundle}/SKILL.md`], (c) =>
  serveMarkdown(c, skill)
);
publicSite.on(
  "GET",
  ["/scripts/agent.mjs", `${bundle}/scripts/agent.mjs`],
  (c) =>
    c.body(helper, 200, {
      "Content-Type": "text/javascript; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    })
);
publicSite.get(`${skillRoot}/*`, (c) => c.notFound());
publicSite.get("/llms.txt", (c) => c.text(index));
publicSite.get("/llms-full.txt", (c) =>
  c.text(
    [
      index,
      ...publicPages.map((page) => sourceFor(page, c.env.ISSUER)),
      skill,
    ].join("\n\n---\n\n")
  )
);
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
    return page
      ? serveMarkdown(c, sourceFor(page, c.env.ISSUER))
      : c.notFound();
  }
  const page = publicPages.find((item) => item.path === path);
  if (!page) {
    return next();
  }
  if (prefersMarkdown(c.req.header("accept") ?? "")) {
    c.res = serveMarkdown(c, sourceFor(page, c.env.ISSUER));
  } else {
    await next();
  }
  c.header("Vary", "Accept", { append: true });
  c.header(
    "Link",
    `<${page.markdown}>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby"`
  );
});
