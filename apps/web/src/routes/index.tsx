import { Button } from "@hey-stranger/ui/components/button";
import { Card } from "@hey-stranger/ui/components/card";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useState } from "react";
import { Access } from "../components/access";
import { SignalArt } from "../components/signal-art";

function Home() {
  const [showDetails, setShowDetails] = useState(false);
  return (
    <div className="split">
      <SignalArt />
      <div className="controls">
        <Card className="entry-panel">
          <div aria-live="polite" className="grid gap-5">
            {showDetails ? (
              <>
                <h2>each app gets a different ID.</h2>
                <p className="text-muted-foreground text-base text-balance">
                  Your passkey stays with your device or password manager. Each
                  app recognizes you by its own ID. You decide whether to share
                  a name or email.
                </p>
              </>
            ) : (
              <>
                <h2>sign in without a username.</h2>
                <p className="text-muted-foreground text-base text-balance">
                  An identity provider that doesn’t need to know your identity.
                </p>
              </>
            )}
          </div>
          <Access />
          <Button onClick={() => setShowDetails(!showDetails)} variant="ghost">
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
  );
}

export const Route = createFileRoute("/")({ component: Home });
