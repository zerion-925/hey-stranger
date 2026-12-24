import { useStranger } from "@hey-stranger/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

function Example() {
  const { identity, status, error, signIn, signOut, checkSession, lastCheck } =
    useStranger("http://localhost:4173", {
      callbackPath: "/hey-stranger/callback",
      checkOnFocus: true,
    });
  if (status === "loading") {
    return null;
  }
  return (
    <>
      <p>{error?.message ?? status}</p>
      {!!identity && (
        <button onClick={checkSession} type="button">
          Check {lastCheck}
        </button>
      )}
      <button
        onClick={
          identity
            ? signOut
            : () => signIn({ returnTo: "/dashboard?view=mine#top" })
        }
        type="button"
      >
        {identity ? "Logout" : "Login"}
      </button>
    </>
  );
}
createRoot(document.body).render(
  <StrictMode>
    <Example />
  </StrictMode>
);
