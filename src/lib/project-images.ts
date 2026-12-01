import type { ProjectImage } from "@/types/portfolio";
import { isPublicHttpsUrl } from "./projects/urls";

/** An empty list means that the demonstrative preview is still in use. */
export function validateProjectImages(images: ProjectImage[] = []) {
  if (images.length > 5) {
    throw new RangeError(
      "Cada projeto aceita de 1 a 5 imagens, ou nenhuma prévia configurada.",
    );
  }

  const ids = new Set<string>();
  for (const image of images) {
    if (!image.id.trim() || ids.has(image.id)) {
      throw new Error(
        "Cada imagem precisa de um identificador único e não vazio.",
      );
    }
    if (
      !(
        (image.src.startsWith("/") && !image.src.startsWith("//")) ||
        isPublicHttpsUrl(image.src)
      ) ||
      !image.alt.trim()
    ) {
      throw new Error(
        "Informe um caminho local ou uma URL HTTPS pública e um texto alternativo para cada imagem.",
      );
    }
    ids.add(image.id);
  }

  return images;
}
