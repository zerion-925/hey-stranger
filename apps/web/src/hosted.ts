import { createStranger } from "@hey-stranger/auth";

const script = document.currentScript;
if (!(script instanceof HTMLScriptElement)) {
  throw new Error("Expected a classic script");
}
const client = createStranger(
  script.dataset.issuer ?? new URL(script.src).origin,
  { callbackPath: script.dataset.callbackPath ?? "/auth/callback" }
);
const ready = client.handleCallback({
  autoRedirect: script.dataset.autoRedirect !== "false",
});
Object.assign(window, { HeyStranger: { ...client, ready } });
if (script.dataset.checkOnFocus === "true") {
  client.startSessionMonitor();
}

function fallback() {
  if (
    document.body.querySelector(":scope > :not(script,style)") ||
    Array.from(document.body.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()
    )
  ) {
    return;
  }
  const message = document.createElement("p");
  message.setAttribute("role", "alert");
  message.textContent = "Sign-in didn’t finish.";
  const link = document.createElement("a");
  link.href = "/";
  link.textContent = "Back to app";
  document.body.appendChild(message);
  document.body.appendChild(link);
}
ready.catch(() => {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", fallback, { once: true });
  } else {
    fallback();
  }
});
