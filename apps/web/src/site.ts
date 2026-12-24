export const repository = "https://github.com/zerion-925/hey-stranger";
export const docs = "/docs";
export const introduction = {
  explanation:
    "Add passkey sign-in to your app without a developer account, API keys or client secrets.",
  summary: "An identity provider that doesn’t need to know your identity.",
};

export function agentPrompt(issuer: string) {
  return `Install the Hey Stranger skill with npx skills add zerion-925/hey-stranger --skill hey-stranger -g. Use ${issuer} as the issuer. Create or reuse your independent agent profile, keep the key private on this device and send me the claim link and fingerprint privately. Leave the passkey confirmation to me. Do not request delegation.`;
}

export function quickstart(issuer: string) {
  const script = `<script src="${issuer}/hey-stranger.js"></script>`;
  return [
    {
      code: `${script}
<button onclick="HeyStranger.signIn().catch(e => this.textContent = e.message)">Sign in</button>`,
      label: "Add a sign-in button",
      lang: "html",
      name: "JavaScript",
    },
    {
      code: `<script src="${issuer}/hey-stranger.js" data-auto-redirect="false"></script>
<a id="result">Signing in…</a>
<script type="module">
  const result = document.querySelector("#result")
  try {
    const returnTo = await HeyStranger.ready
    const { identity } = HeyStranger.getIdentity()
    if (!identity || !returnTo) throw new Error()
    const res = await fetch("/api/session", {
      method: "POST",
      headers: { Authorization: "Bearer " + identity.token }
    })
    if (res.status === 503) {
      result.textContent = "Service unavailable. Reload the app later."
      result.href = "/"
    } else if (!res.ok) throw new Error()
    else location.replace(location.origin + returnTo)
  } catch {
    result.textContent = "Sign-in failed. Try again"
    result.href = "/"
  }
</script>`,
      label: "Handle /auth/callback",
      lang: "html",
      name: "Callback",
    },
    {
      code: `import { createServer } from "node:http"
import { readFileSync } from "node:fs"
import { createStrangerVerifier }
  from "@hey-stranger/auth/server"
import { sessionApp } from "./session.mjs"

const appOrigin = "http://127.0.0.1:3000"
const verify = createStrangerVerifier({
  issuer: "${issuer}", appOrigin,
  authorizationCheck: "required"
})
createServer(sessionApp({
  appOrigin, verify,
  login: readFileSync("login.html"),
  callback: readFileSync("callback.html")
})).listen(3000, "127.0.0.1")`,
      label: "Verify the token on your server",
      lang: "js",
      name: "Server",
    },
  ] as const;
}
