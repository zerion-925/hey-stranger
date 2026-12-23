import {
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(
    `/api/${path}`,
    body === undefined
      ? {}
      : {
          body: JSON.stringify(body),
          headers: { "Content-Type": "application/json" },
          method: "POST",
        }
  );
  if (!response.ok) {
    throw new Error("Request failed. Please try again.");
  }
  return response.json();
}
export async function passkey(
  purpose: "register" | "login" | "add" | "recover" | "claim",
  code?: string
) {
  const options = await api<
    Parameters<typeof startRegistration>[0]["optionsJSON"]
  >("options", { code, purpose });
  const response =
    purpose === "login" || purpose === "claim"
      ? await startAuthentication({
          optionsJSON: {
            challenge: options.challenge,
            userVerification: "required",
          },
        })
      : await startRegistration({ optionsJSON: options });
  return api<{ codes?: string[] }>("finish", { purpose, response });
}
