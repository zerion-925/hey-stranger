export const repository = "https://github.com/zerion-925/hey-stranger";
export const docs = "/docs";
export const introduction = {
  explanation:
    "Add passkey sign-in to your app without a developer account, API keys or client secrets.",
  headline: "Hey, stranger.",
  summary: "An identity provider that doesn’t need to know your identity.",
};
export const agents = {
  description:
    "Send this prompt to your agent. It’ll return a private claim link.",
  headline: "Hey, agent.",
};

export function agentPrompt(issuer: string) {
  return `Install the Hey Stranger skill with npx skills add zerion-925/hey-stranger --skill hey-stranger -g. Use ${issuer} as the issuer. Create or reuse your independent agent profile, keep the key private on this device and send me the claim link and fingerprint privately. Leave the passkey confirmation to me. Do not request delegation.`;
}

export function quickstart(issuer: string) {
  const script = `<script src="${issuer}/hey-stranger.js"></script>`;
  return [
    {
      code: `${script}
<button onclick="HeyStranger.signIn()">Sign in</button>`,
      title: "Add a sign-in button",
    },
    {
      code: `${script}
<a id="result">Signing in…</a>
<script type="module">
  const result = document.querySelector("#result")
  try {
    await HeyStranger.ready
    const { identity } = HeyStranger.getIdentity()
    if (!identity) throw new Error()
    const res = await fetch("/api/session", {
      method: "POST",
      headers: { Authorization: "Bearer " + identity.token }
    })
    if (!res.ok) throw new Error()
    location.replace("/")
  } catch {
    result.textContent = "Sign-in failed. Try again"
    result.href = "/"
  }
</script>`,
      expandable: true,
      title: "Serve this at /auth/callback",
    },
    {
      code: `import { createStrangerVerifier }
  from "@hey-stranger/auth/server"

const verify = createStrangerVerifier({
  issuer: "${issuer}",
  appOrigin: "https://your-app.example"
})
export async function identify(token) {
  const { userId } = await verify(token)
  return userId
}`,
      title: "Verify the bearer token at /api/session",
    },
  ];
}
