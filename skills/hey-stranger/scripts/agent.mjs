import {
  createHash,
  createPrivateKey,
  generateKeyPairSync,
  randomUUID,
  sign,
} from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function generateAgentKey() {
  return generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({
    format: "jwk",
  });
}

function origin(value) {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    value !== url.origin ||
    (url.protocol !== "https:" && !(local && url.protocol === "http:"))
  ) {
    throw new Error("Expected an exact HTTPS origin or loopback origin");
  }
  return url.origin;
}
function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function createAgent(provider, key) {
  const issuer = origin(provider);
  const { kty, crv, x, y } = key;
  if (kty !== "EC" || crv !== "P-256" || !(x && y && key.d)) {
    throw new Error("Expected a private P-256 JWK");
  }
  const jwk = { crv, kty, x, y };
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(jwk))
    .digest("base64url");
  async function post(path, body) {
    const response = await fetch(`${issuer}/agent/${path}`, {
      body: JSON.stringify(body),
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      throw new Error("Agent request rejected");
    }
    return response.json();
  }
  async function prove(payload) {
    const { nonce } = await post("challenge", {});
    const iat = Math.floor(Date.now() / 1000);
    const header = encode({ alg: "ES256", jwk, typ: "hey-stranger-proof+jwt" });
    const claims = encode({
      ...payload,
      aud: `${issuer}/agent/prove`,
      exp: iat + 60,
      iat,
      jti: nonce,
    });
    const input = `${header}.${claims}`;
    const signature = sign("sha256", Buffer.from(input), {
      dsaEncoding: "ieee-p1363",
      key: createPrivateKey({ format: "jwk", key }),
    }).toString("base64url");
    return post("prove", { proof: `${input}.${signature}` });
  }
  return {
    actForOwner: async (appOrigin) => {
      const result = await prove({
        action: "delegate",
        origin: origin(appOrigin),
      });
      return result.id_token;
    },
    claimLink: () => prove({ action: "claim" }),
    fingerprint,
    prepareKey: () => prove({ action: "prepare-key" }),
    register: (label) => prove({ action: "register", label }),
    signIn: async (appOrigin) => {
      const result = await prove({
        action: "sign-in",
        origin: origin(appOrigin),
      });
      return result.id_token;
    },
  };
}

const profilePattern = /^[a-zA-Z0-9_-]{1,60}$/u;
const claimPattern = /^[a-f0-9]{64}$/u;

function checkPrivate(path, directory) {
  const info = lstatSync(path);
  if (
    !(directory ? info.isDirectory() : info.isFile()) ||
    info.uid !== process.getuid() ||
    // biome-ignore lint/suspicious/noBitwiseOperators: reject group and other permission bits
    (info.mode & 0o077) !== 0
  ) {
    throw new Error("Check credential permissions");
  }
}

async function loadAgent(issuer, profile, command) {
  const dir = join(homedir(), ".hey-stranger");
  const init = command === "init";
  const prepare = command === "prepare-key";
  if (init || prepare) {
    mkdirSync(dir, { mode: 0o700, recursive: true });
  }
  checkPrivate(dir, true);
  // Keep profile names distinct on case-insensitive filesystems.
  const id = createHash("sha256")
    .update(JSON.stringify([issuer, profile]))
    .digest("hex");
  const path = join(dir, `${id}.json`);
  if (prepare || (init && !existsSync(path))) {
    const key = generateAgentKey();
    writeFileSync(path, JSON.stringify({ ...key, pending: init }), {
      flag: "wx",
      mode: 0o600,
    });
  }
  checkPrivate(path, false);
  const { pending, ...key } = JSON.parse(readFileSync(path, "utf8"));
  const agent = createAgent(issuer, key);
  if (pending) {
    if (!init) {
      throw new Error("Finish registration first");
    }
    const result = await agent.register(profile);
    if (result.fingerprint !== agent.fingerprint) {
      throw new Error("Unexpected fingerprint");
    }
    // A lost response leaves the original key available for the next init.
    const temp = `${path}.${randomUUID()}`;
    writeFileSync(temp, JSON.stringify(key), { flag: "wx", mode: 0o600 });
    renameSync(temp, path);
  }
  return agent;
}

async function run([command, provider, profile, app, ...rest]) {
  const token = command === "sign-in" || command === "delegate";
  if (
    !(provider && profile && profilePattern.test(profile)) ||
    rest.length ||
    (token ? !app || process.stdout.isTTY : app !== undefined)
  ) {
    throw new Error("Invalid arguments or unsafe output");
  }
  const issuer = origin(provider);
  const agent = await loadAgent(issuer, profile, command);
  switch (command) {
    case "init":
      return agent.fingerprint;
    case "claim": {
      const { url, fingerprint } = await agent.claimLink();
      const prefix = `${issuer}/claim#`;
      if (
        fingerprint !== agent.fingerprint ||
        !(url.startsWith(prefix) && claimPattern.test(url.slice(prefix.length)))
      ) {
        throw new Error("Invalid claim link");
      }
      return JSON.stringify({ fingerprint, url });
    }
    case "prepare-key": {
      const { code, fingerprint } = await agent.prepareKey();
      if (fingerprint !== agent.fingerprint || !claimPattern.test(code)) {
        throw new Error("Invalid replacement");
      }
      return JSON.stringify({ code, fingerprint });
    }
    case "sign-in":
      return agent.signIn(app);
    case "delegate":
      return agent.actForOwner(app);
    default:
      throw new Error("Unknown command");
  }
}

if (import.meta.main) {
  try {
    process.stdout.write(`${await run(process.argv.slice(2))}\n`);
  } catch (error) {
    const message =
      error.code === "EEXIST"
        ? "Profile already exists. Reuse it."
        : "Check the command, profile, credential permissions and provider approval. Pipe tokens to a trusted app client.";
    process.stderr.write(`Hey Stranger failed. ${message}\n`);
    process.exitCode = 1;
  }
}
