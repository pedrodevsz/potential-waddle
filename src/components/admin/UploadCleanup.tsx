"use client";
import { useState, useTransition } from "react";
import { cleanupUploadsAction } from "@/app/admin/upload-actions";

export function UploadCleanup() {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  return (
    <div className="admin-cleanup">
      <button
        type="button"
        className="admin-button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            try {
              setMessage((await cleanupUploadsAction()).message);
            } catch {
              setMessage("Falha de comunicação. Tente novamente.");
            }
          })
        }
      >
        {pending ? "Limpando…" : "Limpar uploads abandonados"}
      </button>
      <p className="admin-hint">
        Uploads não salvos expiram após 24 horas. A limpeza é retomada nas
        visitas a esta página ou pelo botão.
      </p>
      <output className="admin-status" aria-live="polite">
        {message}
      </output>
    </div>
  );
}
