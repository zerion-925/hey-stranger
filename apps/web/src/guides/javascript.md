# JavaScript

Serve the same HTML on the app root and `/auth/callback`. For [self-hosting](/docs/self-hosting), load the script from your provider’s HTTPS origin.

```html
<button id="login" disabled>Sign in</button>
<p role="status"></p>
<script src="https://hey-stranger.xyz/hey-stranger.js"></script>
<script>
  const auth = window.HeyStranger
  const button = document.querySelector("#login")
  function render() {
    const { identity } = auth.getIdentity()
    button.textContent = identity ? "Sign out" : "Sign in"
    button.onclick = identity ? auth.signOut : () => auth.signIn().catch(error => {
      document.querySelector("p").textContent = error.message
    })
    button.disabled = false
  }
  auth.subscribe(render)
  auth.ready.then(render).catch(() => {
    document.querySelector("p").textContent = "Sign-in failed. Try again."
    render()
  })
</script>
```

## Use a bundler

With the workspace build of `@hey-stranger/auth`, replace the script tag and initialization with the following lines. Run the same render function after the callback completes and handle rejection before showing protected content.

```js
import { createStranger } from "@hey-stranger/auth"

const auth = createStranger("https://hey-stranger.xyz")
await auth.handleCallback()
```

## Choose where users return

If `/auth/callback` is taken, set `data-callback-path="/hey-stranger/callback"` on both script tags. With a bundler, pass `{ callbackPath: "/hey-stranger/callback" }` as the second argument to `createStranger`. Serve the callback page at the selected path.

After a successful sign-in the browser returns to the starting page, including its query and fragment. To choose a destination, call `auth.signIn({ returnTo: "/tasks" })`. Use a path starting with one slash. External URLs and callback routes fall back to `/`. The destination stays in the current tab.

## Create a session before leaving the callback

The hosted script navigates automatically after sign-in. If your callback posts to `/api/session`, awaiting `HeyStranger.ready` alone can let the browser leave before the session cookie arrives.

Set `data-auto-redirect="false"` on its script tag or use `auth.handleCallback({ autoRedirect: false })` with a bundler. The script’s `ready` promise or the method returns the local path on success. Wait until your backend accepts the token before calling `location.replace(location.origin + returnTo)`. On failure, show a retry link.

## Verify the result

Send `auth.getIdentity().identity.token` to your [server](/docs/server) only when an identity exists. Keep tokens out of URLs and logs. The browser can display the signed-in state but cannot decide access to server data.

## Browser API

- `signIn({ displayName, returnTo })` starts a redirect. Both options are optional. Catch rejections to explain when session storage is blocked.
- `handleCallback({ autoRedirect })` consumes a matching callback once. The hosted script calls it for you and exposes `ready`.
- `getIdentity()` returns `identity` and a status of `active`, `expired` or `signed-out`. Browser claims are for display only.
- `subscribe(render)` returns an unsubscribe function. Clients for the same issuer share changes in this tab.
- `checkSession()` returns true only for active approval. `checkSessionStatus()` returns the detailed result. `getLastCheck()` reads the last result. [Monitoring](/docs/sessions) is opt-in.
- `signOut()` clears the local identity and pending sign-in.

## Static hosting

Serve your app shell at the callback path with an internal rewrite. For example, on Cloudflare Pages put `/auth/callback /index.html 200` in `_redirects`. Keep the original path and query visible to the client. A redirect to the homepage loses the callback.
