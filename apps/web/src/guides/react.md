# React

Render this component in the browser on both `/` and `/auth/callback`. Use the workspace build of `@hey-stranger/react` until the npm release. For self-hosting, replace the hosted issuer with your provider origin.

```tsx
import { useStranger } from "@hey-stranger/react"

export function Login() {
  const { identity, status, error, signIn, signOut } =
    useStranger("https://hey-stranger.xyz")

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

## Next.js App Router

Save the component above as `app/Login.tsx` with `"use client"` on the first line. Render it from `app/page.tsx` and `app/auth/callback/page.tsx`. For example the callback page can export `export { Login as default } from "../../Login"`. Keep these two pages public.

For a protected request without an app cookie, put this handler in `app/api/me/route.ts`. Set `APP_ORIGIN` to the exact app origin, such as `http://localhost:3000` for development.

```ts
import { createStrangerVerifier, VerificationError } from "@hey-stranger/auth/server"

const verify = createStrangerVerifier({
  issuer: "https://hey-stranger.xyz",
  appOrigin: process.env.APP_ORIGIN!,
  authorizationCheck: "required",
})

export async function GET(request: Request) {
  const bearer = request.headers.get("authorization")
  if (!bearer?.startsWith("Bearer ")) return new Response(null, { status: 401 })
  try {
    const { issuer, userId } = await verify(bearer.slice(7))
    return Response.json({ issuer, userId }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    const rejected = error instanceof VerificationError && error.reason !== "unavailable"
    return new Response(null, { status: rejected ? 401 : 503 })
  }
}
```

From a signed-in click handler call `fetch("/api/me", { headers: { Authorization: "Bearer " + identity.token } })`. Ask for a new sign-in on 401. Offer a retry on 503. For longer sessions see the [Node example](/docs/server).
