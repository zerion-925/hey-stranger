import { createRouter, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { routeTree } from "./routeTree.gen";
import "@hey-stranger/ui/globals.css";
import "./guides.css";

const router = createRouter({ context: {}, routeTree });
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
const root = document.querySelector("#root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>
  );
}
const theme = document.querySelector<HTMLButtonElement>("#theme");
if (theme) {
  theme.hidden = false;
  theme.onclick = () =>
    window.setTheme(
      document.documentElement.classList.contains("dark") ? "light" : "dark"
    );
}

const copy = document.querySelector<HTMLButtonElement>("#copy-guide");
const copyText = copy?.querySelector("span");
if (copy && copyText && navigator.clipboard) {
  copy.hidden = false;
  copy.setAttribute("aria-live", "polite");
  copy.onclick = async () => {
    copy.disabled = true;
    try {
      const response = await fetch(`${location.pathname}.md`);
      if (
        !(
          response.ok &&
          response.headers.get("Content-Type")?.startsWith("text/markdown")
        )
      ) {
        throw new Error("Markdown unavailable");
      }
      await navigator.clipboard.writeText(await response.text());
      copyText.textContent = "Copied";
    } catch {
      copyText.textContent = "Use the Markdown link";
    }
    setTimeout(() => {
      copyText.textContent = "Copy as Markdown";
      copy.disabled = false;
    }, 2000);
  };
}

const menu = document.querySelector<HTMLButtonElement>("#guide-menu");
if (menu) {
  menu.hidden = false;
  menu.onclick = () =>
    menu.setAttribute(
      "aria-expanded",
      String(menu.getAttribute("aria-expanded") !== "true")
    );
}
