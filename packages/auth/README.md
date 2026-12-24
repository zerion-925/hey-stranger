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

The browser returns to the starting path, query and fragment after successful sign-in. Pass `auth.signIn({ returnTo: "/tasks" })` for a specific local path. To finish your own session creation first, use `await auth.handleCallback({ autoRedirect: false })` and navigate to the returned path after success.

The default callback is `/auth/callback`. The only alternative is `/hey-stranger/callback`. Set `{ callbackPath: "/hey-stranger/callback" }` as the second argument to `createStranger` on both pages.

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

For the alternative path, set `config.callbackPath`, mount that route and pass the same path as the third argument to `parseCallback`. For a dynamic destination, store `safeReturnTo(path)` from `@hey-stranger/auth` alongside the pending state and use it after success. External URLs and callback paths fall back to `/`.

Handle errors by denying access. Set `authorizationCheck: "required"` in verifier options to check current approval on every verification. Provider logout and disconnect cannot end an app-owned cookie. There are no refresh tokens. Start sign-in again when needed.

## Independent agents

In the app backend, use `createAgentVerifier(config)` from `@hey-stranger/auth/server` to opt into agent requests. It checks the agent audience, signature, lifetime and live credential status and returns the app-specific `agentId`. The human verifier rejects agent tokens. Apps decide what the identity can do.

This development build prefixes human subjects with `human:` and agent subjects with `agent:`. A human audience is `origin:<app origin>`. An agent audience is `agent:origin:<app origin>`, keeping older human verifiers from accepting agent tokens.

## Act for an owner

The owner must first connect the app, then explicitly approve a time-limited delegation to its exact origin in account settings. Use `createDelegationVerifier(config)` on the app backend. It checks live approval and returns both `userId` and `agentId`. Keep the two identities distinct. Apply your own access rules to the pair on every protected request. The human and independent-agent verifiers both reject delegated tokens.
