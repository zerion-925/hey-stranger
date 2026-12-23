#!/bin/sh
set -eu
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
pnpm --filter @hey-stranger/auth build
pnpm --filter @hey-stranger/react build
for package in auth react; do
  (cd "packages/$package" && pnpm pack --pack-destination "$dir")
done
cd "$dir"
echo '{"private":true,"type":"module"}' > package.json
npm install --no-audit --no-fund --ignore-scripts ./hey-stranger-*.tgz react@19
node --input-type=module <<'JS'
import {createPkceBundle} from '@hey-stranger/auth'
import {createAgent,generateAgentKey} from '@hey-stranger/auth/agent'
import {createStrangerVerifier} from '@hey-stranger/auth/server'
import {useStranger} from '@hey-stranger/react'
import assert from 'node:assert/strict'
assert.equal((await createPkceBundle()).challenge.length,43)
assert.equal(typeof createAgent('https://id.example',await generateAgentKey()).signIn,'function')
assert.equal(typeof createStrangerVerifier,'function')
assert.equal(typeof useStranger,'function')
JS
