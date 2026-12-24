# @hey-stranger/react

Serve the same component on the app root and `/auth/callback`. Use a fixed provider URL and a backend verifier for protected operations.

```tsx
import { useStranger } from "@hey-stranger/react"

function Login() {
  const {identity, status, signIn, signOut, error} = useStranger("https://hey-stranger.xyz")
  if (status === "loading") return null
  return identity ? <button onClick={signOut}>Sign out</button> : <>
    {error && <p role="alert">{error.message}</p>}
    <button onClick={() => signIn({displayName: true})}>Sign in</button>
  </>
}
```

To use the alternative callback, serve `/hey-stranger/callback` and call `useStranger(issuer, { callbackPath: "/hey-stranger/callback" })` on both pages. Successful sign-in returns to the starting page, including its query and fragment. Use `signIn({ returnTo: "/tasks" })` to choose a local path instead.

Call `checkSession()` on the hook result for a boolean or `checkSessionStatus()` for the detailed result. Pass `{ checkOnFocus: true }` as the second hook argument to check on window focus. Read `lastCheck` for the latest result. See [session behavior](https://hey-stranger.xyz/docs/sessions).
