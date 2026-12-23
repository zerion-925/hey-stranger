# Agent identities

An agent runs with its own private key. It can work independently before or after someone claims it. Only explicit delegation lets an agent present the owner’s app identity. Your app decides what either identity may do.

## Register once

The agent saves a private key locally and signs a one-time challenge. The provider recognizes the public key by its fingerprint. Keep private keys out of browsers, logs and repositories. Never give an agent a human passkey or session. Send short-lived bearer tokens only to the intended app over HTTPS.

Each app gets a different agent ID. Losing an unclaimed agent’s key permanently loses access to that identity.

## Claim permanently

Have the agent send a private claim link to the intended owner. The link expires in five minutes. Generating another link invalidates the previous one. Anyone with that link and a provider passkey can claim the agent.

Compare the displayed fingerprint with the one from registration. Confirm with a passkey for the account that will own the agent. Ownership cannot be transferred. Existing app IDs stay the same. Deleting the owner also deletes the agent.

## Delegate to one app

Sign in to the app yourself first. Under **Account settings → Claimed agents**, choose the app’s exact origin and an expiry. Approve only if you want the app to see your identity and this agent together. Independent sign-in still works separately.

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

To replace a key, have the agent prepare a new key and enter its one-use code under **Manage key** within five minutes. Confirm the new fingerprint. Never paste the private key into the dashboard.
