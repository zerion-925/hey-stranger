import { Button } from "@hey-stranger/ui/components/button";
import { Card } from "@hey-stranger/ui/components/card";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Copy } from "lucide-react";
import { useState } from "react";
import { Access } from "../components/access";
import { SignalArt } from "../components/signal-art";

import { agentPrompt, agents, docs, integration, introduction } from "../site";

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
    <section aria-labelledby="agents-title" className="border-t">
      <div className="mx-auto grid w-(--rail) items-center gap-6 px-(--gutter) py-10 md:grid-cols-[1fr_auto] md:gap-16">
        <div className="grid gap-3">
          <h2 className="text-3xl font-bold tracking-tight" id="agents-title">
            {agents.headline}
          </h2>
          <p className="text-muted-foreground max-w-xl">{agents.description}</p>
          <a
            className="decoration-primary w-fit font-semibold underline decoration-2 underline-offset-4"
            href="/docs/agents"
          >
            How agent sign-in works
          </a>
        </div>
        <div className="grid gap-2">
          <Button onClick={copy} variant="outline">
            <Copy aria-hidden="true" />
            Copy prompt for agent
          </Button>
          <span role="status">
            {status === "copied" && "Copied. Paste it into your agent."}
            {status === "manual" && "Select and copy the prompt below."}
          </span>
          {status === "manual" && (
            <textarea
              aria-label="Agent prompt"
              className="w-full max-w-sm border p-2 text-sm"
              readOnly
              rows={7}
              value={prompt}
            />
          )}
        </div>
      </div>
    </section>
  );
}

function Home() {
  const [showDetails, setShowDetails] = useState(false);
  return (
    <>
      <div className="split grow">
        <SignalArt />
        <div className="controls">
          <Card className="entry-panel">
            <div aria-live="polite" className="grid gap-5">
              {showDetails ? (
                <>
                  <h2>{introduction.detail}</h2>
                  <p className="text-muted-foreground text-base text-balance">
                    {introduction.explanation}
                  </p>
                </>
              ) : (
                <>
                  <h2>{introduction.headline}</h2>
                  <p className="text-muted-foreground text-base text-balance">
                    {introduction.summary}
                  </p>
                </>
              )}
            </div>
            <Access />
            <Button
              onClick={() => setShowDetails(!showDetails)}
              variant="ghost"
            >
              {showDetails ? (
                <>
                  back <ArrowLeft aria-hidden="true" />
                </>
              ) : (
                <>
                  how it works <ArrowRight aria-hidden="true" />
                </>
              )}
            </Button>
          </Card>
        </div>
      </div>
      <AgentSetup />
      <section aria-labelledby="developer-title" className="bg-card border-t">
        <div className="mx-auto grid w-(--rail) items-center gap-8 px-(--gutter) py-14 md:grid-cols-2 md:gap-16">
          <div className="grid gap-4">
            <span className="identity">FOR DEVELOPERS</span>
            <h2
              className="text-4xl font-bold tracking-tight"
              id="developer-title"
            >
              {integration.headline}
            </h2>
            <p className="text-muted-foreground">{integration.description}</p>
            <a
              className="decoration-primary flex w-fit items-center gap-2 font-semibold underline decoration-2 underline-offset-4"
              href={docs}
            >
              Read the docs <ArrowRight aria-hidden="true" size={16} />
            </a>
          </div>
          <div className="min-w-0">
            <div className="bg-secondary flex items-center justify-between border border-b-0 px-4 py-2 font-mono text-xs">
              <span>Login.tsx</span>
              <span>React</span>
            </div>
            <pre className="bg-background overflow-auto border p-4 text-sm leading-6">
              <code>{integration.example}</code>
            </pre>
            <p className="text-muted-foreground mt-3 text-sm">
              {integration.note}
            </p>
          </div>
        </div>
      </section>
    </>
  );
}

export const Route = createFileRoute("/")({ component: Home });
