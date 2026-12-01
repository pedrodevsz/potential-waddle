"use server";

import { UploadError } from "@/lib/projects/upload";
import { UnauthorizedError } from "@/lib/server/errors";
import {
  cleanupProjectUploads,
  createUploadDraft,
  discardProjectUpload,
} from "@/lib/server/project-uploads";

function message(error: unknown) {
  if (error instanceof UnauthorizedError)
    return "Sua sessão expirou ou não tem permissão. Entre novamente.";
  if (error instanceof UploadError) return error.message;
  return "Não foi possível concluir a operação de imagens. Tente novamente.";
}
export async function beginUploadAction(projectId: string | null) {
  try {
    return { id: await createUploadDraft(projectId) };
  } catch (error) {
    return { error: message(error) };
  }
}
export async function removeUploadAction(draftId: string, imageId: string) {
  try {
    await discardProjectUpload(draftId, imageId);
    return { success: true };
  } catch (error) {
    return { error: message(error) };
  }
}
export async function cleanupUploadsAction() {
  try {
    const result = await cleanupProjectUploads();
    return {
      message: `${result.deleted} arquivo(s) removido(s). ${result.failed} falha(s); ${result.more} registro(s) aguardando limpeza ou verificação. Execute novamente se houver pendências.`,
    };
  } catch (error) {
    return { message: message(error) };
  }
}
