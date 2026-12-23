import { useStranger } from "@hey-stranger/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

function Example() {
  const { identity, status, error, signIn, signOut } = useStranger(
    "http://localhost:4173"
  );
  if (status === "loading") {
    return null;
  }
  return (
    <>
      <p>{error?.message ?? status}</p>
      <button onClick={identity ? signOut : () => signIn()} type="button">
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
