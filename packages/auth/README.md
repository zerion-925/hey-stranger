# @hey-stranger/auth

Use an exact issuer and application origin. Serve a dedicated callback at `/auth/callback`. The browser client keeps its login transaction and short-lived identity in the current tab. Treat browser claims as display data. Verify tokens on the backend before using them.

```ts
import { createStranger } from "@hey-stranger/auth"

const auth = createStranger("https://id.example")
await auth.handleCallback()
const { identity, status } = auth.getIdentity()
button.onclick = () => auth.signIn({ displayName: true })
logout.onclick = auth.signOut
```

## Server cookie example

Use your framework's server-side session store. Bind the pending transaction to a random Secure, HttpOnly, SameSite=Lax cookie for ten minutes. The callback consumes the transaction even on denial. Keep callback queries out of logs, set no-store and no-referrer and redirect to a fixed local path.

```ts
import {createPkceBundle, createSignInUrl, parseCallback, exchangeCode} from "@hey-stranger/auth"
import {createStrangerVerifier} from "@hey-stranger/auth/server"

const config = {issuer:"https://id.example", appOrigin:"https://app.example"}
const verify = createStrangerVerifier(config)

// GET /login
const pending = await createPkceBundle()
await loginStore.save(request, response, pending, {maxAge:600})
response.redirect(createSignInUrl({...config, ...pending}))

// GET /auth/callback
const {state, verifier} = await loginStore.take(request)
const code = parseCallback(new URL(request.url, config.appOrigin), state)
const token = await exchangeCode({...config, code, verifier})
const {issuer, userId} = await verify(token)
await appSessions.create(response, {issuer, userId})
response.redirect("/")
```

Handle errors by denying access. Set `authorizationCheck: "required"` in verifier options to check current approval on every verification. Provider logout and disconnect cannot end an app-owned cookie. There are no refresh tokens. Start sign-in again when needed.
