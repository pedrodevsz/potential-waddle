"use server";

import { revalidatePath } from "next/cache";
import { markContactAttended } from "@/lib/server/contact-requests";
import { UnauthorizedError } from "@/lib/server/errors";

export async function attendContactAction(id: string) {
  try {
    await markContactAttended(id);
    revalidatePath("/admin/solicitacoes");
    return {
      status: "success" as const,
      message: "Solicitação marcada como atendida.",
    };
  } catch (error) {
    return {
      status: "error" as const,
      message:
        error instanceof UnauthorizedError
          ? "Sessão expirada ou sem permissão. Entre novamente."
          : "Não foi possível confirmar a alteração. Atualize a lista e tente novamente.",
    };
  }
}
