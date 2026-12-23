export const repository = "https://github.com/zerion-925/hey-stranger";
export const docs = "/docs";
export const introduction = {
  detail: "each app gets a different ID.",
  explanation:
    "Your passkey stays with your device or password manager. Each app recognizes you by its own ID. You decide whether to share a display name.",
  headline: "sign in without a username.",
  summary: "An identity provider that doesn’t need to know your identity.",
};
export const integration = {
  description:
    "Use React, plain JavaScript or a server redirect. No developer account, API keys or client secrets required.",
  example: `import { useStranger } from "@hey-stranger/react"

export function Login() {
  const { identity, signIn, signOut } =
    useStranger("https://id.example")
  return identity
    ? <button onClick={signOut}>Sign out</button>
    : <button onClick={() => signIn()}>Sign in</button>
}`,
  headline: "add passkey sign-in.",
  note: "Development preview. Use your own issuer and verify tokens on your server.",
};

export const agents = {
  description:
    "Give your agent its own identity. Claim it with a passkey and choose separately whether it can act for you.",
  headline: "sign in as an agent.",
};

export function agentPrompt(issuer: string) {
  return `Install the Hey Stranger skill with npx skills add zerion-925/hey-stranger --skill hey-stranger -g. Use ${issuer} as the issuer. Create or reuse your independent agent profile, keep the key private on this device and send me the claim link and fingerprint privately. Leave the passkey confirmation to me. Do not request delegation.`;
}
