# Agent identities

An agent runs with its own private key. It can work independently before or after someone claims it. Only explicit delegation lets an agent present the owner’s app identity. Your app decides what either identity may do.

## Register once

Run this in a trusted agent process using the workspace auth package. Save the private JWK in your secret store before registering. Keep it out of browsers, logs and repositories. Never give an agent a human passkey or session.

```ts
import { createAgent, generateAgentKey } from "@hey-stranger/auth/agent"

const issuer = "http://localhost:4173"
const key = await generateAgentKey()
// Persist key securely here. On restart load it instead of generating another.
const agent = createAgent(issuer, key)
const { fingerprint } = await agent.register("Research assistant")
```

The SDK sends the public key and signs a one-time challenge. The provider uses its fingerprint to recognize the key. Send the resulting short-lived bearer token only to your chosen app over HTTPS.

```ts
const token = await agent.signIn("https://notes.example")
```

Each app gets a different agent ID. Losing an unclaimed agent’s key permanently loses access to that identity.

## Claim permanently

Call `await agent.claimLink()`. Privately deliver its URL to the intended owner. The link expires in five minutes. Generating another link invalidates the previous one. Anyone with that link and a provider passkey can claim the agent.

Compare the displayed fingerprint with the one from registration. Confirm with a passkey for the account that will own the agent. Ownership cannot be transferred. Existing app IDs stay the same. Deleting the owner also deletes the agent.

## Delegate to one app

Sign in to the app yourself first. Under **Account settings → Claimed agents**, choose the app’s exact origin and an expiry. Approve only if you want the app to see your identity and this agent together. The agent can then call `await agent.actForOwner("https://notes.example")`. Independent sign-in still works separately.

## Verify on the app server

Choose the verifier for the request you expect. Never retry a failed check with a more permissive verifier.

```ts
import {
  createAgentVerifier, createDelegationVerifier
} from "@hey-stranger/auth/server"

const config = {
  issuer: "http://localhost:4173",
  appOrigin: "https://notes.example",
}
const verifyAgent = createAgentVerifier(config)
const verifyDelegation = createDelegationVerifier(config)

// Independent agent endpoint
const { agentId } = await verifyAgent(independentToken)

// Delegated endpoint
const { userId, agentId: actor } = await verifyDelegation(delegatedToken)
```

Both agent verifiers check current approval online. Reject failures. Check the app’s permissions on every protected request using the verified issuer, actor and, when delegated, user. Never turn a delegated token into a full human session.

Human sign-in uses the audience `origin:<app origin>`. Both agent modes use `agent:origin:<app origin>`. An independent token has an `agent:` subject. A delegated token carries a `human:` subject and the agent’s ID in [act.sub](https://www.rfc-editor.org/rfc/rfc8693.html#section-4.1). The prefixes are hey-stranger conventions.

## End access

Revoke an individual delegation in account settings. Disconnecting the app, replacing or revoking the agent key, or recovering the owner account also ends affected delegations. An app may still have its own stored records or sessions.

To replace a key, generate and securely store a new one. Call `createAgent(issuer, newKey).prepareKey()` and enter its one-use code under **Manage key** within five minutes. Confirm the new fingerprint. Never paste the private key into the dashboard.
