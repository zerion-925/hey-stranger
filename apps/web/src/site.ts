export const repository = "https://github.com/zerion-925/hey-stranger";
export const docs = `${repository}#readme`;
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
