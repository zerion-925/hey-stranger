# JavaScript

Serve the same HTML on the app root and `/auth/callback`. This example loads the script from a [local production build](/docs/self-hosting). Use your trusted HTTPS issuer in production.

```html
<button id="login" disabled>Sign in</button>
<p role="status"></p>
<script src="http://localhost:4173/hey-stranger.js"></script>
<script>
  const auth = window.HeyStranger
  const button = document.querySelector("#login")
  function render() {
    const { identity } = auth.getIdentity()
    button.textContent = identity ? "Sign out" : "Sign in"
    button.onclick = identity ? auth.signOut : () => auth.signIn()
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

const auth = createStranger("http://localhost:4173")
await auth.handleCallback()
```

## Verify the result

Send `auth.getIdentity().identity.token` to your [server](/docs/server) only when an identity exists. Keep tokens out of URLs and logs. The browser can display the signed-in state but cannot decide access to server data.
