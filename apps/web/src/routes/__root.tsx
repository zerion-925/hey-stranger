import { Button } from "@hey-stranger/ui/components/button";
import { createRootRoute, Outlet } from "@tanstack/react-router";
import { Moon, Sun } from "lucide-react";
import { Wordmark } from "../components/wordmark";

import { docs, repository } from "../site";

declare global {
  interface Window {
    setTheme: (theme: "dark" | "light") => void;
  }
}

function toggleTheme() {
  window.setTheme(
    document.documentElement.classList.contains("dark") ? "light" : "dark"
  );
}

export const Route = createRootRoute({
  component: () => (
    <div className="shell">
      <header className="topbar">
        <div className="bar-inner">
          <a href="/">
            <Wordmark />
          </a>
          <nav
            aria-label="Main"
            className="ml-auto flex items-center gap-3 text-sm font-semibold sm:gap-6"
          >
            <a className="hover:underline" href={docs}>
              Docs
            </a>
            <a className="hover:underline" href={repository}>
              GitHub
            </a>
            <Button onClick={toggleTheme} size="icon" variant="ghost">
              <span className="dark:hidden">
                <Moon aria-hidden="true" />
                <span className="sr-only">Use dark theme</span>
              </span>
              <span className="hidden dark:block">
                <Sun aria-hidden="true" />
                <span className="sr-only">Use light theme</span>
              </span>
            </Button>
          </nav>
        </div>
      </header>
      <main className="stage">
        <Outlet />
      </main>
    </div>
  ),
});
