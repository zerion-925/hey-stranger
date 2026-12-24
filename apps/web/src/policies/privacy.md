# Privacy policy

Hey Stranger uses a username and passkeys. You don’t need an email address or phone number. Each app gets its own identifier. This limits linking across apps, but it doesn’t make you anonymous.

## Who this covers

This policy covers the identity service at [hey-stranger.xyz](/). People who run their own instance decide how they handle data. Connected apps have their own privacy policies.

## What we store

- **Account and passkeys.** Your username, a random account ID, passkey identifiers, public keys, counters and the labels you choose. Your authenticator keeps the private keys. We don’t receive your fingerprint or face scan.
- **Recovery and sessions.** We store hashes of recovery codes, their use status, session identifiers in hashed form, session times and short-lived sign-in challenges. These let us verify requests, prevent reuse and sign devices out.
- **Connected apps.** We store each app’s origin, your ID for that origin, approval status and any display name you set. We can tell which apps are connected to the same account.
- **Agents.** We store an agent’s label, key fingerprint, app IDs, claim information and any owner, delegation or expiration details. The agent’s signing key stays on the device running it.

You can type a username or generate a suggestion on your device. People can check whether a username is taken. Choose a pseudonym you don’t use elsewhere.

## What an app receives

We don’t send your username to apps. An approved app gets a signed token containing its own stable ID for you. An app can also receive your display name if you agree to share it. Giving the same name to different apps can help them link your accounts.

An independent agent presents its own ID. When you approve delegation, that app sees both your ID and the acting agent’s ID. Claiming an agent alone does not grant that access.

## Cookies and hosting

The browser uses five-minute challenge cookies and a session cookie that can last up to 30 days. Local storage remembers your theme. The agent skill saves its credentials separately on the host you choose.

Cloudflare hosts the service and database. It processes network information such as your IP address to deliver requests. We use short-lived, hashed rate-limit counters for username checks, recovery and agent requests. See [Cloudflare’s privacy policy](https://www.cloudflare.com/privacypolicy/).

## Retention and deletion

Account records remain until you delete the account or remove individual credentials. Expired sessions and challenges become unusable and are cleaned up on later requests. Unclaimed agents exist independently until claimed or removed. Contact us for help with an unclaimed identity.

In [account settings](/me), you can edit your name, end sessions, revoke delegation or disconnect an app. Disconnecting preserves your app ID for reconnection. Deleting the account removes its passkeys, recovery records, app identities and claimed agents from the live database. Prior versions may remain in [Cloudflare’s database recovery history](https://developers.cloudflare.com/d1/reference/time-travel/) for up to 30 days.

**Apps keep their own data.** Deleting or disconnecting here does not erase records or end sessions inside an app. Contact that app to request deletion. Remove saved passkeys and agent key files from your own devices separately.

## Contact

For privacy requests, including access, correction or deletion, email [privacy@hey-stranger.xyz](mailto:privacy@hey-stranger.xyz). We may need to verify that you control the account. For security issues use [security@hey-stranger.xyz](mailto:security@hey-stranger.xyz).

Email shares your address and message with us. Never include a recovery code, private key, claim link or sign-in token.
