import { Hono } from "hono";
import { html, raw } from "hono/html";
import { marked } from "marked";
import account from "../guides/account.md?raw";
import agents from "../guides/agents.md?raw";
import docs from "../guides/docs.md?raw";
import javascript from "../guides/javascript.md?raw";
import privacy from "../guides/privacy.md?raw";
import react from "../guides/react.md?raw";
import selfHosting from "../guides/self-hosting.md?raw";
import server from "../guides/server.md?raw";
import sessions from "../guides/sessions.md?raw";
import { repository } from "../site";
import type { App } from "./common";

// Only these reviewed, bundled sources may supply HTML.
export const pages = [
  { path: "/docs", source: docs, title: "Get started" },
  { path: "/docs/react", source: react, title: "React" },
  { path: "/docs/javascript", source: javascript, title: "JavaScript" },
  { path: "/docs/server", source: server, title: "Server verification" },
  { path: "/docs/agents", source: agents, title: "Agent identities" },
  { path: "/docs/sessions", source: sessions, title: "Sessions" },
  { path: "/docs/privacy", source: privacy, title: "Identity and privacy" },
  { path: "/docs/account", source: account, title: "Passkeys and recovery" },
  { path: "/docs/self-hosting", source: selfHosting, title: "Self-hosting" },
];
const punctuation = /[^a-z0-9]+/gu;
const heading = /<h2>(?<label>[^<]+)<\/h2>/gu;
function render(source: string) {
  return marked
    .parse(source, { async: false })
    .replace(heading, (_, label: string) => {
      const id = label.toLowerCase().replace(punctuation, "-");
      return `<h2 id="${id}"><a href="#${id}">${label}</a></h2>`;
    });
}

export const guides = new Hono<App>();
guides.get("/docs/*", async (c) => {
  const page = pages.find((item) => item.path === c.req.path);
  if (!page) {
    return c.notFound();
  }
  const next = pages[pages.indexOf(page) + 1];
  const links = pages.map(
    (item) =>
      html`<a href="${item.path}" aria-current="${item === page ? "page" : "false"}">${item.title}</a>`
  );
  const body = html`<div id="guide-site" class="shell">
    <header class="topbar"><div class="bar-inner">
      <a class="brand" href="/"><img src="/favicon.svg" width="32" height="32" alt="">hey stranger</a>
      <nav aria-label="Main"><a href="${repository}">GitHub</a><a href="/">Sign in ↗</a><button type="button" id="theme" hidden>Theme</button></nav>
    </div></header>
    <main class="book">
      <nav aria-label="Documentation"><span>Guides</span>${links}</nav>
      <article>
        <div class="guide-tools"><a href="${page.path}.md" type="text/markdown">Markdown ↗</a><button type="button" id="copy-guide" hidden>Copy as Markdown</button></div>
        ${raw(render(page.source))}
        ${next ? html`<footer><a href="${next.path}">Next · ${next.title} →</a></footer>` : ""}
      </article>
    </main>
  </div>`;
  // Reuse the built shell's theme initialization, hashed assets and styles.
  const shell = await c.env.ASSETS.fetch(new Request(new URL("/", c.req.url)));
  const markup = await shell.text();
  c.header("Content-Security-Policy", "frame-ancestors 'none'");
  c.header("Referrer-Policy", "no-referrer");
  return c.html(
    markup
      .replace(
        "<title>hey stranger</title>",
        `<title>${page.title} · hey stranger</title>`
      )
      .replace('<div id="root"></div>', () => body.toString())
  );
});
