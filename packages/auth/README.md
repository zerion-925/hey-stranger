# @hey-stranger/auth

Use an exact issuer and application origin. Serve a dedicated callback at `/auth/callback`. The browser client keeps its login transaction and short-lived identity in the current tab. Treat browser claims as display data. Verify tokens on the backend before using them.

```ts
import { createStranger } from "@hey-stranger/auth"

const auth = createStranger("https://hey-stranger.xyz")
await auth.handleCallback()
const { identity, status } = auth.getIdentity()
button.onclick = () => auth.signIn({ displayName: true })
logout.onclick = auth.signOut
```

The browser returns to the starting path, query and fragment after successful sign-in. Pass `auth.signIn({ returnTo: "/tasks" })` for a specific local path. To finish your own session creation first, use `await auth.handleCallback({ autoRedirect: false })` and navigate to the returned path after success.

The default callback is `/auth/callback`. The only alternative is `/hey-stranger/callback`. Set `{ callbackPath: "/hey-stranger/callback" }` as the second argument to `createStranger` on both pages.

Use `await auth.checkSession()` for a boolean or `await auth.checkSessionStatus()` for the detailed result. Call `const stop = auth.startSessionMonitor()` to check on window focus. Use `auth.getLastCheck()` from a subscription and call `stop()` on cleanup. An unavailable check preserves local state.

## Server verification

See the [runnable app cookie example](https://hey-stranger.xyz/docs/server) for session creation, protected reads and logout.

```ts
import {createStrangerVerifier} from "@hey-stranger/auth/server"

const verify = createStrangerVerifier({
  issuer: "https://hey-stranger.xyz",
  appOrigin: "https://app.example",
  authorizationCheck: "required"
})
const {issuer, userId} = await verify(token)
```

Deny access on failure. Map `VerificationError.reason` to 401 for `expired`, `revoked` and `invalid_token`, or 503 for `unavailable`. The default offline mode checks signatures and claims without checking live approval. Apps own their cookies. There are no refresh tokens.

## Independent agents

In the app backend, use `createAgentVerifier(config)` from `@hey-stranger/auth/server` to opt into agent requests. It checks the agent audience, signature, lifetime and live credential status and returns the app-specific `agentId`. The human verifier rejects agent tokens. Apps decide what the identity can do.

This development build prefixes human subjects with `human:` and agent subjects with `agent:`. A human audience is `origin:<app origin>`. An agent audience is `agent:origin:<app origin>`, keeping older human verifiers from accepting agent tokens.

## Act for an owner

The owner must first connect the app, then explicitly approve a time-limited delegation to its exact origin in account settings. Use `createDelegationVerifier(config)` on the app backend. It checks live approval and returns both `userId` and `agentId`. Keep the two identities distinct. Apply your own access rules to the pair on every protected request. The human and independent-agent verifiers both reject delegated tokens.
