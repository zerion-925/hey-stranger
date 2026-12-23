import { exportJWK, generateKeyPair, importJWK, type JWK, SignJWT } from "jose";
import { origin } from "./protocol.js";

// Generate once and persist in the agent's own secret store.
export async function generateAgentKey() {
  const pair = await generateKeyPair("ES256", { extractable: true });
  return exportJWK(pair.privateKey);
}

export function createAgent(provider: string, key: JWK) {
  const issuer = origin(provider);
  const { kty, crv, x, y } = key;
  if (kty !== "EC" || crv !== "P-256" || !(x && y && key.d)) {
    throw new Error("Expected a private P-256 JWK");
  }
  const jwk = { crv, kty, x, y };
  async function post<T>(path: string, body: object): Promise<T> {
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
  async function prove<T>(payload: Record<string, unknown>) {
    const { nonce } = await post<{ nonce: string }>("challenge", {});
    const proof = await new SignJWT(payload)
      .setProtectedHeader({ alg: "ES256", jwk, typ: "hey-stranger-proof+jwt" })
      .setAudience(`${issuer}/agent/prove`)
      .setIssuedAt()
      .setExpirationTime("60s")
      .setJti(nonce)
      .sign(await importJWK(key, "ES256"));
    return post<T>("prove", { proof });
  }
  return {
    actForOwner: async (appOrigin: string) => {
      const result = await prove<{ id_token: string }>({
        action: "delegate",
        origin: origin(appOrigin),
      });
      return result.id_token;
    },
    claimLink: () =>
      prove<{ url: string; fingerprint: string }>({ action: "claim" }),
    prepareKey: () =>
      prove<{ code: string; fingerprint: string }>({ action: "prepare-key" }),
    register: (label: string) =>
      prove<{ fingerprint: string }>({ action: "register", label }),
    signIn: async (appOrigin: string) => {
      const result = await prove<{ id_token: string }>({
        action: "sign-in",
        origin: origin(appOrigin),
      });
      return result.id_token;
    },
  };
}
