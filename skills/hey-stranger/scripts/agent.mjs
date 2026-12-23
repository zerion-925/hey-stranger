import { createPrivateKey, generateKeyPairSync, sign } from "node:crypto";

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
