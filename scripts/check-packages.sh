#!/bin/sh
set -eu
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
pnpm --filter @hey-stranger/auth build
pnpm --filter @hey-stranger/react build
for package in auth react; do
  (cd "packages/$package" && pnpm pack --pack-destination "$dir")
done
cp apps/web/examples/session.mjs "$dir/session.mjs"
cp LICENSE "$dir/LICENSE"
cd "$dir"
echo '{"private":true,"type":"module"}' > package.json
npm install --no-audit --no-fund --ignore-scripts ./hey-stranger-*.tgz react@19
for package in auth react; do
  cmp LICENSE "node_modules/@hey-stranger/$package/LICENSE"
done
node --input-type=module <<'JS'
import {sessionApp} from "./session.mjs"
import {createServer} from "node:http"
import {once} from "node:events"
import {createPkceBundle} from '@hey-stranger/auth'
import {createAgentVerifier,createDelegationVerifier,createStrangerVerifier} from '@hey-stranger/auth/server'
import {useStranger} from '@hey-stranger/react'
import assert from 'node:assert/strict'
assert.equal((await createPkceBundle()).challenge.length,43)
await assert.rejects(import('@hey-stranger/auth/agent'),{code:'ERR_PACKAGE_PATH_NOT_EXPORTED'})
assert.equal(typeof createAgentVerifier,'function')
assert.equal(typeof createDelegationVerifier,'function')
assert.equal(typeof createStrangerVerifier,'function')
assert.equal(typeof useStranger,'function')
const appOrigin="http://localhost:3000"
const verify=createStrangerVerifier({appOrigin, issuer:"https://hey-stranger.xyz"})
const server=createServer(sessionApp({appOrigin,verify})).listen(0,"127.0.0.1")
await once(server,"listening")
try {
  const url=`http://127.0.0.1:${server.address().port}`
  assert.equal((await fetch(url+"/api/me")).status,401)
  assert.equal((await fetch(url+"/api/session",{method:"POST",headers:{origin:appOrigin,authorization:"Bearer invalid"}})).status,401)
} finally { server.close() }
JS
