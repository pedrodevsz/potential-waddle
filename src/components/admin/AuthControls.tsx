"use client";

import { createAuthClient } from "better-auth/react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

const authClient = createAuthClient();

export function AuthControls({
  mode,
  enabled = true,
}: {
  mode: "login" | "logout";
  enabled?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);

  async function act() {
    if (submitting.current || !enabled) return;
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      if (mode === "login") {
        const result = await authClient.signIn.social({
          provider: "github",
          callbackURL: "/admin",
          errorCallbackURL: "/login?error=access_denied",
          newUserCallbackURL: "/admin",
        });
        if (result.error) throw new Error("Login indisponível.");
      } else {
        const result = await authClient.signOut();
        if (result.error) throw new Error("Logout indisponível.");
        router.replace("/login");
        router.refresh();
      }
    } catch {
      setError(
        mode === "login"
          ? "Não foi possível iniciar o login. Tente novamente."
          : "Não foi possível sair. Tente novamente.",
      );
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        className="admin-button"
        disabled={!enabled || pending}
        onClick={act}
      >
        {pending
          ? mode === "login"
            ? "Redirecionando…"
            : "Saindo…"
          : mode === "login"
            ? "Entrar com GitHub"
            : "Sair"}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
