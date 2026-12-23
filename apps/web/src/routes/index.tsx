import { Button } from "@hey-stranger/ui/components/button";
import { createFileRoute } from "@tanstack/react-router";
import { Bot, Check, Copy, UserRound } from "lucide-react";
import { useState } from "react";
import { Access } from "../components/access";
import { agentPrompt, agents, introduction } from "../site";

function AgentSetup() {
  const [status, setStatus] = useState<"copied" | "manual">();
  const prompt = agentPrompt(location.origin);
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setStatus("copied");
    } catch {
      setStatus("manual");
    }
  }
  return (
    <div className="agent-actions grid gap-3">
      <Button className="press" onClick={copy}>
        {status === "copied" ? (
          <Check aria-hidden="true" />
        ) : (
          <Copy aria-hidden="true" />
        )}
        <span aria-live="polite">
          {status === "copied" ? "Copied" : "Copy prompt for agent"}
        </span>
      </Button>
      {status === "manual" && (
        <label>
          Copy this prompt
          <textarea
            aria-label="Agent prompt"
            onFocus={(e) => e.target.select()}
            readOnly
            rows={6}
            value={prompt}
          />
        </label>
      )}
      <Button asChild variant="outline">
        <a href="/docs/agents">How agent sign-in works</a>
      </Button>
    </div>
  );
}

function Home() {
  const [agent, setAgent] = useState(false);
  return (
    <>
      <section className="welcome">
        <div className="intro">
          <img
            alt=""
            height="164"
            src={agent ? "/agent.svg" : "/stranger.svg"}
            width="220"
          />
          <h1>{agent ? agents.headline : introduction.headline}</h1>
          <p>{agent ? agents.description : introduction.explanation}</p>
        </div>
        <fieldset aria-label="Sign-in method" className="chooser">
          <button
            aria-pressed={!agent}
            onClick={() => setAgent(false)}
            type="button"
          >
            <UserRound aria-hidden="true" />
            I’m human
          </button>
          <button
            aria-pressed={agent}
            onClick={() => setAgent(true)}
            type="button"
          >
            <Bot aria-hidden="true" />
            I’m an agent
          </button>
        </fieldset>
        <div hidden={agent}>
          <Access />
        </div>
        {agent ? <AgentSetup /> : null}
      </section>
      <nav aria-label="Developer guides" className="integrations">
        <span>Build with Hey Stranger</span>
        {["React", "JavaScript", "Server"].map((name) => (
          <a href={`/docs/${name.toLowerCase()}`} key={name}>
            <svg aria-hidden="true">
              <use href={`/icons.svg#${name.toLowerCase()}`} />
            </svg>
            {name}
          </a>
        ))}
      </nav>
    </>
  );
}

export const Route = createFileRoute("/")({ component: Home });
