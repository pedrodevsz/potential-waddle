"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type FormEvent,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import { deleteProjectAction } from "@/app/admin/actions";
import type { ProjectResult } from "@/lib/projects/schema";

export function DeleteProjectButton({
  id,
  title,
}: {
  id: string;
  title: string;
}) {
  const router = useRouter();
  const headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  const submitting = useRef(false);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ProjectResult | null>(null);
  useEffect(() => {
    if (result?.status === "error") feedback.current?.focus();
  }, [result]);

  function remove(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setResult(null);
    startTransition(async () => {
      try {
        const response = await deleteProjectAction(id, title);
        setResult(response);
        if (response.status === "success") {
          dialog.current?.close();
          router.replace("/admin?notice=deleted");
          router.refresh();
        }
      } catch {
        setResult({
          status: "error",
          message: "Não foi possível excluir. Tente novamente.",
        });
      } finally {
        submitting.current = false;
      }
    });
  }

  return (
    <>
      <button
        type="button"
        className="admin-button"
        onClick={() => {
          setResult(null);
          dialog.current?.showModal();
        }}
        aria-label={`Excluir ${title}`}
      >
        Excluir
      </button>
      <dialog
        className="admin-dialog"
        ref={dialog}
        aria-labelledby={headingId}
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
      >
        <form onSubmit={remove} aria-busy={pending}>
          <h2 id={headingId}>Excluir “{title}”?</h2>
          <p>
            O projeto e suas referências de imagens serão removidos do
            portfólio.
          </p>
          {result?.status === "error" && (
            <>
              <p role="alert" tabIndex={-1} ref={feedback}>
                {result.message}
              </p>
              {result.code === "UNAUTHORIZED" && (
                <Link href="/login">Entrar novamente</Link>
              )}
            </>
          )}
          <div className="admin-actions">
            <button
              type="button"
              className="admin-button"
              disabled={pending}
              onClick={() => dialog.current?.close()}
            >
              Cancelar
            </button>
            <button type="submit" className="admin-button" disabled={pending}>
              {pending ? "Excluindo…" : "Confirmar exclusão"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
