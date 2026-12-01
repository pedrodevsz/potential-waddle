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
import { saveProjectAction } from "@/app/admin/actions";
import type { ProjectRecord, ProjectResult } from "@/lib/projects/schema";
import { ProjectImagesEditor } from "./ProjectImagesEditor";
import { useProjectImages } from "./useProjectImages";

export function ProjectForm({ initial }: { initial?: ProjectRecord }) {
  const router = useRouter();
  const prefix = useId();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [repositoryUrl, setRepositoryUrl] = useState(
    initial?.repositoryUrl ?? "",
  );
  const [technologies, setTechnologies] = useState(
    initial?.technologies.join(", ") ?? "",
  );
  const editor = useProjectImages(initial?.images, initial?.id ?? null);
  const [result, setResult] = useState<ProjectResult | null>(null);
  const [pending, startTransition] = useTransition();
  const submitting = useRef(false);
  const feedback = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (result?.status === "error") feedback.current?.focus();
  }, [result]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || editor.blocked) return;
    submitting.current = true;
    setResult(null);
    startTransition(async () => {
      try {
        const response = await saveProjectAction(
          initial?.id ?? null,
          {
            title,
            repositoryUrl,
            technologies: technologies
              .split(/[,\n]/)
              .map((item) => item.trim())
              .filter(Boolean),
            images: editor.images.map(({ id, src, alt, fileId }) => ({
              id,
              src,
              alt,
              ...(fileId ? { fileId } : {}),
            })),
          },
          editor.draft.current,
        );
        setResult(response);
        if (response.status === "success") {
          router.replace("/admin?notice=saved");
          router.refresh();
        }
      } catch {
        setResult({
          status: "error",
          message:
            "Falha de comunicação. Seus dados continuam no formulário. Tente novamente.",
        });
      } finally {
        submitting.current = false;
      }
    });
  }

  return (
    <form className="admin-form" onSubmit={submit} aria-busy={pending}>
      <div
        ref={feedback}
        tabIndex={-1}
        className="admin-feedback"
        role={result?.status === "error" ? "alert" : "status"}
      >
        {result && (
          <>
            <p>{result.message}</p>
            {!!result.errors?.length && (
              <ul>
                {Array.from(new Set(result.errors)).map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            )}
            {result.code === "UNAUTHORIZED" && (
              <Link href="/login">Entrar novamente</Link>
            )}
          </>
        )}
      </div>
      <fieldset disabled={pending}>
        <legend className="sr-only">Dados do projeto</legend>
        <label htmlFor={`${prefix}-title`}>Título</label>
        <input
          id={`${prefix}-title`}
          name="title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
          maxLength={120}
          autoComplete="off"
        />
        <label htmlFor={`${prefix}-repo`}>URL do repositório</label>
        <input
          id={`${prefix}-repo`}
          name="repositoryUrl"
          type="url"
          value={repositoryUrl}
          onChange={(event) => setRepositoryUrl(event.target.value)}
          required
          maxLength={2048}
          placeholder="https://"
        />
        <label htmlFor={`${prefix}-tech`}>Tecnologias</label>
        <p id={`${prefix}-tech-help`} className="admin-hint">
          Separe por vírgula ou linha. Até 20 tecnologias, com até 40 caracteres
          cada.
        </p>
        <textarea
          id={`${prefix}-tech`}
          name="technologies"
          value={technologies}
          onChange={(event) => setTechnologies(event.target.value)}
          required
          maxLength={1000}
          rows={3}
          aria-describedby={`${prefix}-tech-help`}
        />
        <ProjectImagesEditor
          editor={editor}
          prefix={prefix}
          disabled={pending}
        />
        <div className="admin-actions admin-save">
          <button
            type="submit"
            className="admin-button admin-primary"
            disabled={editor.blocked || !editor.images.length}
          >
            {pending ? "Salvando…" : "Salvar projeto"}
          </button>
          <Link href="/admin">Voltar à lista</Link>
        </div>
      </fieldset>
      {pending && <output className="admin-status">Salvando projeto…</output>}
    </form>
  );
}
