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
export async function passkey(purpose: "register" | "login") {
  const options = await api<
    Parameters<typeof startRegistration>[0]["optionsJSON"]
  >("options", { purpose });
  const response =
    purpose === "register"
      ? await startRegistration({ optionsJSON: options })
      : await startAuthentication({
          optionsJSON: {
            challenge: options.challenge,
            userVerification: "required",
          },
        });
  return api("finish", { purpose, response });
}
