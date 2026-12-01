"use client";

import { useEffect, useState } from "react";
import { ContactIcon } from "./ContactIcon";

export function EmailContact({ email }: { email: string }) {
  const [status, setStatus] = useState<"idle" | "copying" | "copied" | "error">(
    "idle",
  );
  const copied = status === "copied";
  const failed = status === "error";

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setStatus("idle"), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copyEmail() {
    if (status === "copying") return;
    setStatus("copying");
    try {
      await navigator.clipboard.writeText(email);
      setStatus("copied");
    } catch {
      setStatus("error");
    }
  }

  return (
    <>
      <button
        type="button"
        className="footer-contact-button contact-email"
        aria-label="Copiar e-mail"
        aria-disabled={status === "copying"}
        onClick={copyEmail}
      >
        <ContactIcon kind="email" />
        <span
          className="footer-contact-label footer-email-label"
          aria-hidden="true"
        >
          <span style={{ visibility: copied ? "hidden" : "visible" }}>
            Copiar e-mail
          </span>
          <span style={{ visibility: copied ? "visible" : "hidden" }}>
            E-mail copiado!
          </span>
        </span>
      </button>
      <output
        className={
          failed
            ? "footer-email-feedback footer-feedback"
            : copied
              ? "sr-only footer-email-success footer-email-feedback footer-feedback"
              : "sr-only"
        }
        aria-live="polite"
        aria-atomic="true"
      >
        {copied
          ? "E-mail copiado!"
          : failed
            ? "Não foi possível copiar o e-mail. Verifique a permissão da área de transferência e tente novamente."
            : ""}
      </output>
    </>
  );
}
