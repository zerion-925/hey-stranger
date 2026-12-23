# Identity and privacy

Each app receives a stable pseudonymous subject for its exact origin. Two apps see different IDs for the same person. A different scheme, host or port also changes the ID.

## What the app sees

Use the verified issuer and subject to find an account. The app can request an optional display name. You can sign in without sharing it. A name shared with several apps can help them link your accounts.

## What the provider sees

The provider knows which apps are connected to your account. It stores public passkey credentials and hashed recovery codes. Passkey private keys stay with your authenticator. This service does not promise anonymity.

## Disconnect or delete

Disconnecting removes approval and keeps the app ID stable on reconnect. Changing your display name clears approval to share it. [Deleting your account](/docs/account) removes provider identities. Apps may keep their own records.
