# React

Render this component in the browser on both `/` and `/auth/callback`. Use the workspace build of `@hey-stranger/react` until the npm release. Replace the local issuer with your provider origin when deploying.

```tsx
import { useStranger } from "@hey-stranger/react"

export function Login() {
  const { identity, status, error, signIn, signOut } =
    useStranger("http://localhost:4173")

  if (status === "loading") return null
  if (identity) return <button onClick={signOut}>Sign out</button>
  return <>
    {error && <p role="alert">{error.message}</p>}
    <button onClick={() => signIn()}>Sign in</button>
  </>
}
```

## Choose the callback and destination

If `/auth/callback` is taken, use `useStranger(issuer, { callbackPath: "/hey-stranger/callback" })` on both pages and serve the new route.

After sign-in, the hook returns to the starting page with its query and fragment. Use `signIn({ returnTo: "/tasks" })` to choose a different local path. External URLs and callback routes fall back to `/`.

## Request a display name

Use `signIn({ displayName: true })` to ask for a name. A user can decline sharing and still sign in. Treat `identity.claims.name` as optional display text.

## Protect your app

Send `identity.token` over HTTPS to your own [backend verifier](/docs/server). The hook handles the callback, including a declined request. It also tracks expiry. Let the person sign in again when the token expires. If your app sets a cookie, end that [session](/docs/sessions) on logout too.
