import { z } from "zod";
import { isPublicHttpsUrl } from "./urls";

const httpsUrl = z
  .string()
  .trim()
  .min(1, "Informe a URL.")
  .max(2048, "A URL deve ter até 2048 caracteres.")
  .refine(isPublicHttpsUrl, "Use uma URL HTTPS pública, sem credenciais.");

export const projectImageSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[a-zA-Z0-9_-]+$/, "Identificador de imagem inválido."),
    src: httpsUrl,
    fileId: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,128}$/)
      .optional(),
    alt: z
      .string()
      .trim()
      .min(1, "Descreva a imagem.")
      .max(300, "A descrição deve ter até 300 caracteres."),
  })
  .strict();

export const projectInputSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Informe o título.")
      .max(120, "O título deve ter até 120 caracteres."),
    images: z
      .array(projectImageSchema)
      .min(1, "Adicione pelo menos uma imagem.")
      .max(5, "Use no máximo cinco imagens.")
      .refine(
        (images) =>
          new Set(images.map((image) => image.id)).size === images.length,
        "Cada imagem deve ter um identificador único.",
      ),
    repositoryUrl: httpsUrl,
    technologies: z
      .array(
        z
          .string()
          .trim()
          .min(1, "Tecnologia vazia.")
          .max(40, "Cada tecnologia deve ter até 40 caracteres."),
      )
      .min(1, "Informe pelo menos uma tecnologia.")
      .max(20, "Use no máximo 20 tecnologias.")
      .refine(
        (items) =>
          new Set(items.map((item) => item.toLowerCase())).size ===
          items.length,
        "Não repita tecnologias.",
      ),
  })
  .strict();

export const projectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, "Identificador de projeto inválido.");
export type ProjectInput = z.infer<typeof projectInputSchema>;
export type ProjectRecord = ProjectInput & {
  id: string;
  createdAt: string;
  updatedAt: string;
};
export type ProjectResult = {
  status: "success" | "error";
  message: string;
  id?: string;
  errors?: string[];
  code?: "UNAUTHORIZED";
};
