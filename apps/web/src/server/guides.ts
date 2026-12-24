import { Hono } from "hono";
import { html, raw } from "hono/html";
import account from "../guides/account.md?guide";
import agents from "../guides/agents.md?guide";
import docs from "../guides/docs.md?guide";
import javascript from "../guides/javascript.md?guide";
import privacy from "../guides/privacy.md?guide";
import react from "../guides/react.md?guide";
import selfHosting from "../guides/self-hosting.md?guide";
import server from "../guides/server.md?guide";
import sessions from "../guides/sessions.md?guide";
import guidelines from "../policies/guidelines.md?guide";
import privacyPolicy from "../policies/privacy.md?guide";
import terms from "../policies/terms.md?guide";
import type { App } from "./common";

// Only these reviewed, bundled sources may supply HTML.
export const pages = [
  { path: "/docs", ...docs, title: "Get started" },
  { path: "/docs/react", ...react, title: "React" },
  { path: "/docs/javascript", ...javascript, title: "JavaScript" },
  { path: "/docs/server", ...server, title: "Server verification" },
  { path: "/docs/agents", ...agents, title: "Agent identities" },
  { path: "/docs/sessions", ...sessions, title: "Sessions" },
  { path: "/docs/privacy", ...privacy, title: "Identity and privacy" },
  { path: "/docs/account", ...account, title: "Passkeys and recovery" },
  { path: "/docs/self-hosting", ...selfHosting, title: "Self-hosting" },
];
export const policies = [
  { path: "/privacy", ...privacyPolicy, title: "Privacy policy" },
  { path: "/terms", ...terms, title: "Terms of use" },
  { path: "/guidelines", ...guidelines, title: "Acceptable use" },
];
export const guides = new Hono<App>();
guides.on(
  "GET",
  ["/docs/*", ...policies.map((item) => item.path)],
  async (c) => {
    const policy = policies.find((item) => item.path === c.req.path);
    const page = policy ?? pages.find((item) => item.path === c.req.path);
    if (!page) {
      return c.notFound();
    }
    const links = pages.map(
      (item) =>
        html`<a href="${item.path}" aria-current="${item === page ? "page" : "false"}"><svg aria-hidden="true"><use href="/icons.svg#${item.path.split("/")[2] ?? "book"}"></use></svg>${item.title}</a>`
    );
    const body = policy
      ? html`<main class="book policy"><article>${raw(page.markup)}<footer>Effective December ${page.path === "/privacy" ? "24" : "23"}, 2026</footer></article></main>`
      : html`<main class="book">
      <nav aria-label="Documentation">
        <button type="button" hidden id="guide-menu" aria-controls="guide-links" aria-expanded="false"><svg aria-hidden="true"><use href="/icons.svg#menu"></use></svg>Guides</button>
        <div id="guide-links">${links}</div>
      </nav>
      <article>
        ${raw(page.markup)}
        <footer class="guide-tools"><a href="${page.path}.md" type="text/markdown">Markdown</a><button type="button" id="copy-guide" hidden><svg aria-hidden="true"><use href="/icons.svg#copy"></use></svg><span>Copy as Markdown</span></button></footer>
      </article>
    </main>`;
    // Reuse the built shell's theme initialization, hashed assets and styles.
    const shell = await c.env.ASSETS.fetch(
      new Request(new URL("/", c.req.url))
    );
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
  }
);
