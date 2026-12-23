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

## Independent agents

Use the server-side `@hey-stranger/auth/agent` entry point in the agent process. Generate a private key once and put it in your own secret store. Keep it out of the browser, logs and client applications. Only a public key and signed proofs go to the issuer.

```ts
import { createAgent, generateAgentKey } from "@hey-stranger/auth/agent"

const key = await generateAgentKey()
const agent = createAgent("https://id.example", key)
await agent.register("Research assistant")
const token = await agent.signIn("https://app.example")
```

Reopen the client with the saved key for later sign-ins. Send the short-lived bearer token only to the intended app over HTTPS. Losing an independent agent's key loses access to its identity.

In the app backend, use `createAgentVerifier(config)` from `@hey-stranger/auth/server` to opt into agent requests. It checks the agent audience, signature, lifetime and live credential status and returns the app-specific `agentId`. The human verifier rejects agent tokens. Apps decide what the identity can do.

This development build prefixes human subjects with `human:` and agent subjects with `agent:`. A human audience is `origin:<app origin>`. An agent audience is `agent:origin:<app origin>`, keeping older human verifiers from accepting agent tokens.

## Claim and manage an agent

Call `await agent.claimLink()` to get a one-use URL and key fingerprint. Deliver them privately to the intended owner. Anyone with the link and a provider passkey can claim the agent during the next five minutes. Requesting another link invalidates the previous one.

Compare the fingerprint before confirming with a passkey. That account permanently owns the agent. Claiming does not grant access to the owner's data. Deleting the owner deletes the agent.

To rotate a key, save a new private key in the agent's secret store. On a client created from that new key, call `prepareKey()` instead of registering. Enter the returned code within five minutes under **Account settings → Claimed agents → Manage key**. Check the fingerprint afterward. Revoking or replacing the key invalidates current agent sign-ins on the next online verification. The app-specific identity stays the same.

## Act for an owner

The owner must first connect the app, then explicitly approve a time-limited delegation to its exact origin in account settings. The agent can call `await agent.actForOwner(appOrigin)` with its own key. Use `createDelegationVerifier(config)` on the app backend. It checks live approval and returns both `userId` and `agentId`. Keep the two identities distinct. Apply your own access rules to the pair on every protected request. The human and independent-agent verifiers both reject delegated tokens.
