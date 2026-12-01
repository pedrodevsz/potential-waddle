"use client";
import Image from "next/image";
import type { useProjectImages } from "./useProjectImages";

export function ProjectImagesEditor({
  editor,
  prefix,
  disabled,
}: {
  editor: ReturnType<typeof useProjectImages>;
  prefix: string;
  disabled: boolean;
}) {
  const { images, patch, setImages, blocked } = editor;
  function reorder(index: number, direction: number) {
    setImages((items) => {
      const copy = [...items];
      const next = index + direction;
      if (next < 0 || next >= copy.length) return items;
      [copy[index], copy[next]] = [copy[next], copy[index]];
      return copy;
    });
  }
  return (
    <>
      <div className="admin-section-title">
        <h2>Imagens</h2>
        <span aria-live="polite">{images.length} de 5</span>
      </div>
      <p className="admin-hint">
        A primeira imagem será a capa. JPEG, PNG ou WebP, até 5 MB por arquivo.
        O envio não salva o projeto.
      </p>
      <label htmlFor="project-image-picker">
        Selecionar imagens do computador
      </label>
      <input
        id="project-image-picker"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        disabled={disabled || images.length >= 5}
        onChange={(event) => {
          editor.selectFiles(event.target.files);
          event.target.value = "";
        }}
      />
      <output className="admin-hint admin-status">{editor.notice}</output>
      <ol className="admin-image-list">
        {images.map((image, index) => (
          <li key={image.id}>
            <fieldset
              className="admin-image-fields"
              disabled={disabled || image.state === "removing"}
            >
              <legend>
                Imagem {index + 1}
                {index === 0 ? " · Capa" : ""}
              </legend>
              {(image.src || image.preview) && (
                <Image
                  className="admin-upload-preview"
                  src={image.src || image.preview || ""}
                  alt={image.alt || "Prévia da imagem selecionada"}
                  width={640}
                  height={400}
                  unoptimized
                />
              )}
              {!image.local && !image.fileId && (
                <>
                  <label htmlFor={`${prefix}-${image.id}-src`}>
                    URL da imagem
                  </label>
                  <input
                    id={`${prefix}-${image.id}-src`}
                    type="url"
                    value={image.src}
                    onChange={(event) =>
                      patch(image.id, { src: event.target.value })
                    }
                    required
                    maxLength={2048}
                    placeholder="https://"
                  />
                </>
              )}
              <label htmlFor={`${prefix}-${image.id}-alt`}>
                Texto alternativo
              </label>
              <input
                id={`${prefix}-${image.id}-alt`}
                value={image.alt}
                onChange={(event) =>
                  patch(image.id, { alt: event.target.value })
                }
                required
                maxLength={300}
              />
              <div aria-live="polite" aria-atomic="true">
                {image.state === "uploading" && (
                  <>
                    <progress
                      max={100}
                      value={image.progress ?? 0}
                      aria-label={`Envio da imagem ${index + 1}`}
                    />
                    <p>
                      {(image.progress ?? 0) >= 90
                        ? "Processando no ImageKit…"
                        : `Enviando… ${image.progress ?? 0}%`}
                    </p>
                  </>
                )}
                {image.state === "ready" && (
                  <p>Imagem enviada. Salve o projeto para associá-la.</p>
                )}
                {image.state === "removing" && <p>Removendo imagem…</p>}
                {image.error && <p role="alert">{image.error}</p>}
              </div>
              <div className="admin-actions">
                <button
                  type="button"
                  className="admin-button"
                  disabled={index === 0}
                  onClick={() => reorder(index, -1)}
                  aria-label={`Mover imagem ${index + 1} para cima`}
                >
                  Subir
                </button>
                <button
                  type="button"
                  className="admin-button"
                  disabled={index === images.length - 1}
                  onClick={() => reorder(index, 1)}
                  aria-label={`Mover imagem ${index + 1} para baixo`}
                >
                  Descer
                </button>
                <button
                  type="button"
                  className="admin-button"
                  onClick={() => void editor.remove(image.id)}
                  aria-label={`Remover imagem ${index + 1}`}
                >
                  {image.state === "uploading" ? "Cancelar envio" : "Remover"}
                </button>
                {image.local && image.state === "error" && (
                  <button
                    type="button"
                    className="admin-button"
                    onClick={() => void editor.upload(image.id)}
                  >
                    Tentar envio novamente
                  </button>
                )}
              </div>
            </fieldset>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="admin-button"
        disabled={disabled || images.length >= 5}
        onClick={() => {
          const id = crypto.randomUUID();
          setImages((items) => [...items, { id, src: "", alt: "" }]);
          requestAnimationFrame(() =>
            document.getElementById(`${prefix}-${id}-src`)?.focus(),
          );
        }}
      >
        Adicionar por URL
      </button>
      {blocked && (
        <output className="admin-hint admin-status">
          Conclua, tente novamente ou remova os envios com erro antes de salvar.
        </output>
      )}
    </>
  );
}
