"use client";
import { useEffect, useRef, useState } from "react";
import {
  beginUploadAction,
  removeUploadAction,
} from "@/app/admin/upload-actions";
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from "@/lib/projects/upload";
import type { ProjectImage } from "@/types/portfolio";

export type EditorImage = ProjectImage & {
  state?: "uploading" | "ready" | "error" | "removing";
  progress?: number;
  error?: string;
  preview?: string;
  local?: boolean;
};

export function useProjectImages(
  initial: ProjectImage[] | undefined,
  projectId: string | null,
) {
  const [images, setState] = useState<EditorImage[]>(
    initial ?? [{ id: "image-initial", src: "", alt: "" }],
  );
  const rows = useRef(images);
  const [notice, setNotice] = useState("");
  const draft = useRef<string | undefined>(undefined);
  const draftPromise = useRef<Promise<string> | null>(null);
  const files = useRef(new Map<string, File>());
  const previews = useRef(new Set<string>());
  const requests = useRef(new Map<string, XMLHttpRequest>());
  const active = useRef(true);

  function setImages(update: (items: EditorImage[]) => EditorImage[]) {
    rows.current = update(rows.current);
    if (active.current) setState(rows.current);
  }
  function patch(id: string, update: Partial<EditorImage>) {
    setImages((items) =>
      items.map((item) => (item.id === id ? { ...item, ...update } : item)),
    );
  }
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      for (const xhr of requests.current.values()) xhr.abort();
      for (const preview of previews.current) URL.revokeObjectURL(preview);
      // Durable server records handle abandoned uploads, including a closed tab.
    };
  }, []);

  async function ensureDraft() {
    if (draft.current) return draft.current;
    draftPromise.current ??= beginUploadAction(projectId)
      .then((result) => {
        if (!result.id) throw new Error(result.error);
        draft.current = result.id;
        return result.id;
      })
      .finally(() => {
        draftPromise.current = null;
      });
    return draftPromise.current;
  }

  async function upload(id: string) {
    const file = files.current.get(id);
    if (!file) return;
    patch(id, { state: "uploading", error: undefined, progress: 0 });
    try {
      if (
        !IMAGE_TYPES.includes(file.type) ||
        !file.size ||
        file.size > MAX_IMAGE_BYTES
      )
        throw new Error(
          "Selecione JPEG, PNG ou WebP com até 5 MB. Remova esta imagem para escolher outro arquivo.",
        );
      const draftId = await ensureDraft();
      if (
        !active.current ||
        !rows.current.some(
          (item) => item.id === id && item.state === "uploading",
        )
      )
        return;
      const result = await new Promise<{ src: string; fileId: string }>(
        (resolve, reject) => {
          const xhr = new XMLHttpRequest();
          requests.current.set(id, xhr);
          xhr.open("POST", "/api/admin/images");
          xhr.timeout = 120000;
          xhr.setRequestHeader("Content-Type", file.type);
          xhr.setRequestHeader("X-Upload-Draft", draftId);
          xhr.setRequestHeader("X-Image-Id", id);
          xhr.setRequestHeader(
            "X-Image-Manifest",
            JSON.stringify(rows.current.map((item) => item.id)),
          );
          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable)
              patch(id, {
                progress: Math.min(
                  90,
                  Math.round((event.loaded / event.total) * 90),
                ),
              });
          };
          xhr.onload = () => {
            try {
              const value = JSON.parse(xhr.responseText);
              if (
                xhr.status !== 200 ||
                typeof value.src !== "string" ||
                typeof value.fileId !== "string"
              )
                throw new Error(value.error || "O envio não foi confirmado.");
              resolve(value);
            } catch (error) {
              reject(error);
            }
          };
          xhr.onerror = xhr.ontimeout = () =>
            reject(
              new Error(
                "Falha de rede. Aguarde até 90 segundos e tente novamente; um upload já recebido será recuperado.",
              ),
            );
          xhr.onabort = () => reject(new Error("Envio interrompido."));
          xhr.send(file);
        },
      );
      if (
        rows.current.some(
          (item) => item.id === id && item.state === "uploading",
        )
      )
        patch(id, {
          ...result,
          state: "ready",
          progress: 100,
          error: undefined,
        });
    } catch (error) {
      if (
        rows.current.some(
          (item) => item.id === id && item.state === "uploading",
        )
      )
        patch(id, {
          state: "error",
          error:
            error instanceof Error
              ? error.message
              : "Falha no envio. Tente novamente.",
        });
    } finally {
      requests.current.delete(id);
    }
  }

  function selectFiles(selected: FileList | null) {
    if (!selected?.length) return;
    const existing = rows.current.filter(
      (item) => item.local || item.src || item.alt,
    );
    if (existing.length + selected.length > 5) {
      setNotice(
        "Use no máximo cinco imagens, incluindo os envios pendentes. Remova uma antes de adicionar outras.",
      );
      return;
    }
    setNotice("");
    const additions = Array.from(selected).map((file) => {
      const id = crypto.randomUUID();
      const preview = IMAGE_TYPES.includes(file.type)
        ? URL.createObjectURL(file)
        : undefined;
      if (preview) previews.current.add(preview);
      files.current.set(id, file);
      return {
        id,
        src: "",
        alt: "",
        preview,
        local: true,
        state: "uploading" as const,
      };
    });
    setImages(() => [...existing, ...additions]);
    for (const image of additions) void upload(image.id);
  }

  async function remove(id: string) {
    const item = rows.current.find((row) => row.id === id);
    if (!item) return;
    patch(id, { state: "removing", error: undefined });
    requests.current.get(id)?.abort();
    try {
      if (item.local && (draft.current || draftPromise.current)) {
        const draftId = await ensureDraft();
        const result = await removeUploadAction(draftId, id);
        if (result.error) throw new Error(result.error);
      }
      if (item.preview) {
        URL.revokeObjectURL(item.preview);
        previews.current.delete(item.preview);
      }
      files.current.delete(id);
      setImages((items) => items.filter((row) => row.id !== id));
      setNotice(
        "Imagem removida. As alterações no projeto só serão aplicadas ao salvar.",
      );
      requestAnimationFrame(() =>
        document.getElementById("project-image-picker")?.focus(),
      );
    } catch (error) {
      patch(id, {
        state: "error",
        error:
          error instanceof Error
            ? error.message
            : "Não foi possível remover. Tente remover novamente.",
      });
    }
  }

  return {
    images,
    setImages,
    patch,
    selectFiles,
    upload,
    remove,
    notice,
    draft,
    blocked: images.some((item) =>
      ["uploading", "error", "removing"].includes(item.state ?? ""),
    ),
  };
}
