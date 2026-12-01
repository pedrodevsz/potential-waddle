"use server";

import { revalidatePath, updateTag } from "next/cache";
import { after } from "next/server";
import { ZodError } from "zod";
import type { ProjectResult } from "@/lib/projects/schema";
import { UploadError } from "@/lib/projects/upload";
import { requireAdmin } from "@/lib/server/auth";
import { ProjectNotFoundError, UnauthorizedError } from "@/lib/server/errors";
import { cleanupProjectUploads } from "@/lib/server/project-uploads";
import {
  createAdminProject,
  deleteAdminProject,
  PROJECTS_TAG,
  updateAdminProject,
} from "@/lib/server/projects";

function invalidateProjects() {
  updateTag(PROJECTS_TAG);
  revalidatePath("/");
  revalidatePath("/admin");
}

function failure(error: unknown): ProjectResult {
  if (error instanceof UnauthorizedError)
    return {
      status: "error",
      code: "UNAUTHORIZED",
      message:
        "Sua sessão expirou ou você não tem permissão. Entre novamente para continuar.",
    };
  if (error instanceof ZodError)
    return {
      status: "error",
      message: "Confira os campos indicados.",
      errors: error.issues.map((issue) =>
        typeof issue.path[1] === "number"
          ? `Imagem ${issue.path[1] + 1}: ${issue.message}`
          : issue.message,
      ),
    };
  if (error instanceof UploadError)
    return { status: "error", message: error.message };
  if (error instanceof ProjectNotFoundError)
    return { status: "error", message: error.message };
  return {
    status: "error",
    message:
      "Não foi possível concluir a operação. Os dados preenchidos foram preservados. Tente novamente.",
  };
}

export async function saveProjectAction(
  id: string | null,
  input: unknown,
  draftId?: string,
): Promise<ProjectResult> {
  try {
    await requireAdmin();
    const savedId =
      id === null
        ? await createAdminProject(input, draftId)
        : await updateAdminProject(id, input, draftId);
    invalidateProjects();
    after(() => cleanupProjectUploads(1).catch(() => undefined));
    return { status: "success", message: "Projeto salvo.", id: savedId };
  } catch (error) {
    return failure(error);
  }
}

export async function deleteProjectAction(
  id: string,
  title: string,
): Promise<ProjectResult> {
  try {
    await requireAdmin();
    await deleteAdminProject(id, title);
    invalidateProjects();
    after(() => cleanupProjectUploads(1).catch(() => undefined));
    return { status: "success", message: "Projeto excluído." };
  } catch (error) {
    return failure(error);
  }
}
