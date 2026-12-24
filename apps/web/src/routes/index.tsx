import { Button } from "@hey-stranger/ui/components/button";
import { createFileRoute } from "@tanstack/react-router";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { introduction } from "../site";
import examples from "../site.ts?examples";
import "../home.css";

function Snippet({ name, tokens: template }: (typeof examples)[number]) {
  const [status, setStatus] = useState("");
  const tokens = template.map(({ content, ...token }) => ({
    ...token,
    content: content.replaceAll("https://issuer.example", location.origin),
  }));
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        tokens.map((t) => t.content).join("")
      );
      setStatus("Copied");
    } catch {
      setStatus("Select code to copy");
    }
    setTimeout(() => setStatus(""), 2500);
  }
  return (
    <div className="snippet">
      <pre>
        <code>
          {tokens.map(({ offset, color, content }) => (
            <span key={offset} style={{ color }}>
              {content}
            </span>
          ))}
        </code>
      </pre>
      <button aria-label={`Copy ${name} code`} onClick={copy} type="button">
        <span aria-live="polite">{status}</span>
        {status === "Copied" ? (
          <Check aria-hidden="true" />
        ) : (
          <Copy aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

function Home() {
  return (
    <div className="home">
      <div className="pitch">
        <div className="mascots">
          <img alt="" height="164" src="/stranger.svg" width="220" />
          <img alt="" height="164" src="/agent.svg" width="220" />
        </div>
        <h1>{introduction.summary}</h1>
        <p>{introduction.explanation}</p>
        <div className="start">
          <Button asChild className="press">
            <a href="/docs">Get started</a>
          </Button>
          <Button asChild variant="outline">
            <a href="/docs/self-hosting">Self-host</a>
          </Button>
        </div>
      </div>
      <section aria-label="Integration examples" className="examples">
        {examples.map((example) => (
          <details
            key={example.name}
            name="example"
            open={example.name === "JavaScript"}
          >
            <summary>{example.label}</summary>
            <Snippet {...example} />
            {example.name === "Server" && (
              <a className="text-link" href="/docs/server">
                Get session.mjs and run the example
              </a>
            )}
          </details>
        ))}
        <nav aria-label="Developer guides" className="integrations">
          {["JavaScript", "React", "Server", "Agents"].map((name) => (
            <a href={`/docs/${name.toLowerCase()}`} key={name}>
              <svg aria-hidden="true">
                <use href={`/icons.svg#${name.toLowerCase()}`} />
              </svg>
              {name}
            </a>
          ))}
        </nav>
      </section>
    </div>
  );
}
export const Route = createFileRoute("/")({ component: Home });
