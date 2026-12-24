import { Button } from "@hey-stranger/ui/components/button";
import { createFileRoute } from "@tanstack/react-router";
import { Bot, Check, Copy, UserRound } from "lucide-react";
import { useState } from "react";
import { Access } from "../components/access";
import { agentPrompt } from "../site";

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
      <p>
        Paste the prompt into your agent, then open the private link it sends
        back.
      </p>
    </div>
  );
}

function Auth() {
  const [agent, setAgent] = useState(false);
  return (
    <section className="welcome">
      <div className="intro">
        <img
          alt=""
          height="164"
          src={agent ? "/agent.svg" : "/stranger.svg"}
          width="220"
        />
        <h1>{agent ? "Hey, agent." : "Hey, stranger."}</h1>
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
      {agent ? (
        <AgentSetup />
      ) : (
        <div>
          <Access />
        </div>
      )}
    </section>
  );
}

export const Route = createFileRoute("/auth")({ component: Auth });
