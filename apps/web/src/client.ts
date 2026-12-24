import {
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";

export class RequestError extends Error {
  readonly status: number;
  constructor(status: number) {
    super("Request failed. Please try again.");
    this.status = status;
  }
}

export async function api<T>(
  path: string,
  body?: unknown,
  session?: string
): Promise<T> {
  const response = await fetch(
    `/api/${path}`,
    body === undefined
      ? {}
      : {
          body: JSON.stringify(body),
          headers: {
            "Content-Type": "application/json",
            ...(session ? { "X-HS-Session": session } : {}),
          },
          method: "POST",
        }
  );
  const stale = response.headers.get("X-HS-Session");
  if (
    response.status === 428 &&
    stale &&
    !session &&
    body !== undefined &&
    path !== "finish"
  ) {
    const purpose = "reauth";
    const optionsJSON = await api<Assertion>("options", { purpose }, stale);
    const assertion = await startAuthentication({ optionsJSON });
    await api("finish", { purpose, response: assertion }, stale);
    return api<T>(path, body, stale);
  }
  if (!response.ok) {
    throw new RequestError(response.status);
  }
  return response.json() as Promise<T>;
}

export type Registration = PublicKeyCredentialCreationOptionsJSON;
type Assertion = PublicKeyCredentialRequestOptionsJSON;
export interface Result {
  codes?: string[];
}

export async function login(username: string) {
  const options = await api<Registration | Assertion>("options", {
    purpose: "login",
    username: username.trim() || undefined,
  });
  if ("user" in options) {
    return options;
  }
  const response = await startAuthentication({ optionsJSON: options });
  await api("finish", { purpose: "login", response });
}

export async function register(optionsJSON: Registration) {
  const response = await startRegistration({ optionsJSON });
  return api<Result>("finish", { purpose: "register", response });
}

export async function passkey(
  purpose: "add" | "recover" | "claim",
  code?: string,
  label?: string
) {
  const options = { code, purpose };
  const response =
    purpose === "claim"
      ? await startAuthentication({
          optionsJSON: await api<Assertion>("options", options),
        })
      : await startRegistration({
          optionsJSON: await api<Registration>("options", options),
        });
  return api<Result>("finish", { label, purpose, response });
}
