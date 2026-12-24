import { createStranger } from "@hey-stranger/auth";

const script = document.currentScript;
if (!(script instanceof HTMLScriptElement)) {
  throw new Error("Expected a classic script");
}
const client = createStranger(
  script.dataset.issuer ?? new URL(script.src).origin,
  { callbackPath: script.dataset.callbackPath ?? "/auth/callback" }
);
Object.assign(window, {
  HeyStranger: {
    ...client,
    ready: client.handleCallback({
      autoRedirect: script.dataset.autoRedirect !== "false",
    }),
  },
});
