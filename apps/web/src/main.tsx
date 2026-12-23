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
} else {
  const theme = document.querySelector<HTMLButtonElement>("#theme");
  if (theme) {
    theme.hidden = false;
    theme.onclick = () =>
      window.setTheme(
        document.documentElement.classList.contains("dark") ? "light" : "dark"
      );
  }
}
