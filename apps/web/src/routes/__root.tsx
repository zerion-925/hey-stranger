import { createRootRoute, Outlet } from "@tanstack/react-router";

declare global {
  interface Window {
    setTheme: (theme: "dark" | "light") => void;
  }
}

export const Route = createRootRoute({
  component: () => (
    <main className="stage">
      <Outlet />
    </main>
  ),
});
