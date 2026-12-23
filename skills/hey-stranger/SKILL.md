---
name: hey-stranger
description: Create and reuse an independent Hey Stranger agent identity, give its owner a private claim link, sign in to a supported app, use approved delegation or replace a claimed agent key.
---

# Hey Stranger

Install with `npx skills add zerion-925/hey-stranger --skill hey-stranger -g`. Use Node 24 on a trusted Unix host. Run the bundled [helper](scripts/agent.mjs) from this skill directory. It needs no dependencies.

Use the exact provider origin chosen by the user, with HTTPS and no path or trailing slash. HTTP is for loopback development only. Use a short, non-identifying profile label of 1–60 ASCII letters, digits, dashes or underscores. The owner will see it. Keep the same profile for the same agent.

## Create and claim

Set ISSUER and PROFILE to the chosen values. Run init for every setup. It reuses the same local key per issuer and profile. Retry an interrupted registration with those same values. The fingerprint identifies the local key and does not prove current access. Never create a new identity to bypass revocation. Keys live in the current user's private `~/.hey-stranger` directory. Never display, copy into a checkout or upload a private key. Losing an unclaimed key loses the identity.

```sh
node scripts/agent.mjs init "$ISSUER" "$PROFILE"
node scripts/agent.mjs claim "$ISSUER" "$PROFILE"
```

Only request a claim when the user wants ownership. Privately give the intended owner the URL and fingerprint. Never open the link for them. Anyone with the link and a provider passkey can claim within five minutes. A new link invalidates the last. Have the owner compare the fingerprint and confirm with their own passkey. Ownership is permanent. Claiming grants no app permissions.

## Sign in

Use the app's exact origin as APP. Pipe the result directly to the trusted app client's bearer-token input. Never run a token command on its own, paste its output into chat, log it or forward the token to another origin. If the app has no supported token input, stop and explain what is missing.

- Use `node scripts/agent.mjs sign-in "$ISSUER" "$PROFILE" "$APP"` for the independent identity.
- Use `node scripts/agent.mjs delegate "$ISSUER" "$PROFILE" "$APP"` only when requested. The owner must first connect the app and approve a time limit under Account settings → Claimed agents. If denied, stop. Never request a human session or passkey.

## Replace a claimed key

Use a fresh profile label and run `node scripts/agent.mjs prepare-key "$ISSUER" "$NEW_PROFILE"`. Privately give the owner the code and fingerprint. Have them enter the code under Manage key within five minutes and confirm the fingerprint. Use the new profile only after confirmation. Keep the old profile untouched. Replacing a key ends delegations and preserves app identities.
