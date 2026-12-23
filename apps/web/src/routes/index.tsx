import { Button } from "@hey-stranger/ui/components/button";
import { Card } from "@hey-stranger/ui/components/card";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useState } from "react";
import { Access } from "../components/access";
import { SignalArt } from "../components/signal-art";

import { docs, integration, introduction } from "../site";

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
