import { readFile } from "node:fs/promises";
import { Marked } from "marked";
import { createHighlighter } from "shiki";
import type { Plugin } from "vite";
import { quickstart } from "./src/site";

const heading = /<h2>(?<label>[^<]+)<\/h2>/gu;
const punctuation = /[^a-z0-9]+/gu;
const theme = "github-dark-default";
const shiki = createHighlighter({
  langs: ["html", "js", "ts", "tsx", "sh"],
  themes: [theme, "github-light-default"],
});

// Only compiled markup and token colors ship to the Worker or browser.
export const highlight: Plugin = {
  enforce: "pre",
  async load(id) {
    if (id.endsWith(".md?guide")) {
      let source = await readFile(id.slice(0, -"?guide".length), "utf8");
      if (id.endsWith("/server.md?guide")) {
        const file = new URL("./examples/session.mjs", import.meta.url);
        this.addWatchFile(file.pathname);
        const sessionSource = await readFile(file, "utf8");
        source = source.replace("<!-- session.mjs -->", () =>
          sessionSource.trim()
        );
      }
      const highlighter = await shiki;
      const markdown = new Marked({
        renderer: {
          code({ text, lang }) {
            return highlighter.codeToHtml(text, {
              lang: lang || "text",
              themes: { dark: theme, light: "github-light-default" },
            });
          },
        },
      });
      const markup = markdown
        .parse(source, { async: false })
        .replace(heading, (_, label: string) => {
          const slug = label.toLowerCase().replace(punctuation, "-");
          return `<h2 id="${slug}"><a href="#${slug}">${label}</a></h2>`;
        });
      return `export default ${JSON.stringify({ markup, source })}`;
    }
    if (id.endsWith("/site.ts?examples")) {
      const highlighter = await shiki;
      const examples = quickstart("https://issuer.example").map(
        ({ name, label, code, lang }) => {
          const tokens = highlighter
            .codeToTokensBase(code, { lang, theme })
            .flat()
            .map(({ offset, color }, i, all) => ({
              color,
              content: code.slice(offset, all[i + 1]?.offset),
              offset,
            }));
          return { label, name, tokens };
        }
      );
      return `export default ${JSON.stringify(examples)}`;
    }
  },
  name: "highlight-examples",
};
