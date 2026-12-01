"use client";

import { useRef, useState, useTransition } from "react";
import { attendContactAction } from "@/app/admin/solicitacoes/actions";

export function AttendContactButton({ id }: { id: string }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{
    status: string;
    message: string;
  } | null>(null);
  const busy = useRef(false);
  return (
    <div>
      <button
        type="button"
        className="admin-button"
        disabled={pending || result?.status === "success"}
        onClick={() => {
          if (busy.current) return;
          busy.current = true;
          startTransition(async () => {
            try {
              setResult(await attendContactAction(id));
            } catch {
              setResult({
                status: "error",
                message: "Falha de comunicação. Tente novamente.",
              });
            } finally {
              busy.current = false;
            }
          });
        }}
      >
        {pending ? "Salvando…" : "Marcar como atendida"}
      </button>
      {result && (
        <output className="admin-status" aria-live="polite">
          {result.message}
        </output>
      )}
    </div>
  );
}
