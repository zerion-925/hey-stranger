import { createFileRoute } from "@tanstack/react-router";
import { Access } from "../components/access";
export const Route = createFileRoute("/recover")({
  component: () => (
    <div className="controls">
      <Access recovery />
    </div>
  ),
});
