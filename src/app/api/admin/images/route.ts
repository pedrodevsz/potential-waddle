import { z } from "zod";
import { MAX_IMAGE_BYTES, UploadError } from "@/lib/projects/upload";
import { requireAdmin } from "@/lib/server/auth";
import { UnauthorizedError } from "@/lib/server/errors";
import { receiveProjectImage } from "@/lib/server/project-uploads";

export async function POST(request: Request) {
  try {
    await requireAdmin();
    // Cookie-authenticated endpoint: enforce the configured origin, never trust Host.
    if (
      !process.env.BETTER_AUTH_URL ||
      request.headers.get("origin") !==
        new URL(process.env.BETTER_AUTH_URL).origin
    )
      return Response.json(
        { error: "Origem não autorizada." },
        { status: 403 },
      );
    const draftId = z
      .string()
      .uuid()
      .parse(request.headers.get("x-upload-draft"));
    const id = z
      .string()
      .min(1)
      .max(80)
      .parse(request.headers.get("x-image-id"));
    const manifestRaw = request.headers.get("x-image-manifest");
    if (!manifestRaw || manifestRaw.length > 1000)
      throw new UploadError("Lista de imagens inválida.");
    const manifest = JSON.parse(manifestRaw);
    if (Number(request.headers.get("content-length")) > MAX_IMAGE_BYTES)
      throw new UploadError("Cada imagem deve ter até 5 MB.");
    const reader = request.body?.getReader();
    if (!reader) throw new UploadError("Selecione um arquivo.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > MAX_IMAGE_BYTES) {
          await reader.cancel();
          throw new UploadError("Cada imagem deve ter até 5 MB.");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return Response.json(
      await receiveProjectImage(draftId, id, manifest, bytes),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof UnauthorizedError)
      return Response.json(
        { error: "Sessão ausente ou sem permissão. Entre novamente." },
        { status: 401 },
      );
    if (error instanceof UploadError)
      return Response.json({ error: error.message }, { status: 400 });
    if (error instanceof z.ZodError || error instanceof SyntaxError)
      return Response.json(
        { error: "Dados do upload inválidos." },
        { status: 400 },
      );
    return Response.json(
      {
        error:
          "O envio não foi confirmado. Seus campos foram preservados; aguarde e tente novamente.",
      },
      { status: 503 },
    );
  }
}
