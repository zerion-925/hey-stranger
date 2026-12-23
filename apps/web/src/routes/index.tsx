import { Button } from "@hey-stranger/ui/components/button";
import { createFileRoute } from "@tanstack/react-router";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { introduction, quickstart } from "../site";
import "../home.css";

function Step({
  title,
  code,
  expandable,
}: {
  title: string;
  code: string;
  expandable?: boolean;
}) {
  const [expanded, setExpanded] = useState(!expandable);
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus("Copied");
    } catch {
      setExpanded(true);
      setStatus("Select the code to copy");
    }
    setTimeout(() => setStatus(""), 2500);
  }
  return (
    <li>
      <div>
        <h2>{title}</h2>
        <button
          aria-label={`Copy code for ${title}`}
          onClick={copy}
          type="button"
        >
          <span aria-live="polite">{status}</span>
          {status === "Copied" ? (
            <Check aria-hidden="true" />
          ) : (
            <Copy aria-hidden="true" />
          )}
        </button>
      </div>
      <pre hidden={!expanded}>
        <code>{code}</code>
      </pre>
      {!!expandable && (
        <button
          aria-expanded={expanded}
          className="expand"
          onClick={() => setExpanded(!expanded)}
          type="button"
        >
          {expanded ? "Hide callback code" : "Show callback code"}
        </button>
      )}
    </li>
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
      </div>
      <ol aria-label="JavaScript quickstart" className="quickstart">
        {quickstart(location.origin).map((step) => (
          <Step key={step.title} {...step} />
        ))}
      </ol>
    </div>
  );
}

export const Route = createFileRoute("/")({ component: Home });
