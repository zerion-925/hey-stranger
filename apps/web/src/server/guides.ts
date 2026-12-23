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
import guidelines from "../policies/guidelines.md?raw";
import privacyPolicy from "../policies/privacy.md?raw";
import terms from "../policies/terms.md?raw";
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
export const policies = [
  { path: "/privacy", source: privacyPolicy, title: "Privacy policy" },
  { path: "/terms", source: terms, title: "Terms of use" },
  { path: "/guidelines", source: guidelines, title: "Acceptable use" },
];
const punctuation = /[^a-z0-9]+/gu;
const heading = /<h2>(?<label>[^<]+)<\/h2>/gu;
function render(source: string) {
  return marked
    .parse(source, { async: false })
    .replaceAll("<pre>", '<pre tabindex="0">')
    .replace(heading, (_, label: string) => {
      const id = label.toLowerCase().replace(punctuation, "-");
      return `<h2 id="${id}"><a href="#${id}">${label}</a></h2>`;
    });
}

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
      ? html`<main class="book policy"><article>${raw(render(page.source))}<footer>Effective December 23, 2026</footer></article></main>`
      : html`<main class="book">
      <nav aria-label="Documentation">
        <button type="button" hidden id="guide-menu" aria-controls="guide-links" aria-expanded="false"><svg aria-hidden="true"><use href="/icons.svg#menu"></use></svg>Guides</button>
        <div id="guide-links">${links}</div>
      </nav>
      <article>
        ${raw(render(page.source))}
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
