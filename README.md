# hey-stranger
An identity provider that doesn’t need to know your identity.

## Local development

The [Edge Stack](https://github.com/zerion-925/edge-stack/tree/f4818a46a761ca2a985c98bb5dbceabe7c752423) scaffold runs a React frontend and a Hono Worker in one app. It currently includes the introduction, theme controls and a health check. Passkey registration and login use local D1 on http://localhost:4173.

Use Node 24.15 or later in the Node 24 series and the pnpm version pinned in the root manifest.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm --filter @hey-stranger/web migrate
pnpm dev
```

Open the URL printed by Vite. The Worker responds to `GET /api/health`.

## Checks

```sh
pnpm check
pnpm typecheck
pnpm cf-typegen:check
pnpm knip
pnpm test
pnpm build
pnpm --filter @hey-stranger/web exec playwright install chromium
pnpm test:e2e
```

## Account settings

Open `/me` after signing in. Sensitive changes require a passkey sign-in within the last five minutes. Email is optional. To enable it, configure `MAIL_ENDPOINT` and `MAIL_TOKEN` as server secrets. The HTTPS endpoint receives a bearer-authenticated JSON POST with `to` and `url`. Deliver the URL unchanged and return a 2xx status. Keep verification URLs out of logs. Links expire in 15 minutes and require the matching signed-in account.
