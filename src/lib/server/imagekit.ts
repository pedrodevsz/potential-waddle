import "server-only";
import { z } from "zod";
import { UploadError } from "@/lib/projects/upload";

const assetSchema = z.object({
  fileId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  filePath: z.string(),
  fileType: z.literal("image"),
});

function config() {
  const { IMAGEKIT_PRIVATE_KEY, IMAGEKIT_PUBLIC_KEY, IMAGEKIT_URL_ENDPOINT } =
    process.env;
  if (!IMAGEKIT_PRIVATE_KEY || !IMAGEKIT_PUBLIC_KEY || !IMAGEKIT_URL_ENDPOINT)
    throw new UploadError(
      "O serviço de imagens não está configurado no servidor.",
    );
  const url = new URL(IMAGEKIT_URL_ENDPOINT);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new UploadError(
      "O serviço de imagens não está configurado corretamente.",
    );
  return {
    endpoint: url.href.replace(/\/$/, ""),
    authorization: `Basic ${Buffer.from(`${IMAGEKIT_PRIVATE_KEY}:`).toString("base64")}`,
  };
}

async function request(url: string, options: RequestInit = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: config().authorization },
    signal: AbortSignal.timeout(45000),
    cache: "no-store",
  });
  if (!response.ok && !(options.method === "DELETE" && response.status === 404))
    throw new UploadError(
      "O ImageKit não confirmou a operação. Tente novamente.",
    );
  return response;
}

export function assetMetadata(raw: unknown, name: string) {
  const asset = assetSchema.parse(raw);
  if (asset.filePath !== `/portfolio-projects/${name}`)
    throw new UploadError("O provedor retornou uma imagem inesperada.");
  return { fileId: asset.fileId, src: `${config().endpoint}${asset.filePath}` };
}

export async function uploadImage(
  bytes: Uint8Array,
  mime: string,
  name: string,
  tag: string,
) {
  const body = new FormData();
  body.set("file", new Blob([new Uint8Array(bytes)], { type: mime }), name);
  body.set("fileName", name);
  body.set("folder", "/portfolio-projects");
  body.set("useUniqueFileName", "false");
  body.set("overwriteFile", "false");
  body.set("tags", tag);
  body.set(
    "checks",
    '"file.mime" IN ["image/jpeg","image/png","image/webp"] AND "file.size" <= 5242880',
  );
  const response = await request(
    "https://upload.imagekit.io/api/v1/files/upload",
    { method: "POST", body },
  );
  return assetMetadata(await response.json(), name);
}

/** Recover an uncertain upload using a server-generated tag and exact path. */
export async function findUploadedImage(name: string, tag: string) {
  if (!/^portfolio-upload-[a-f0-9-]{36}$/.test(tag))
    throw new UploadError("Upload inválido.");
  const query = new URLSearchParams({ tags: tag, limit: "100" });
  const response = await request(`https://api.imagekit.io/v1/files?${query}`);
  const assets = z
    .array(z.object({ filePath: z.string() }).passthrough())
    .parse(await response.json());
  const asset = assets.find(
    (item) => item.filePath === `/portfolio-projects/${name}`,
  );
  return asset ? assetMetadata(asset, name) : null;
}

export async function deleteImage(fileId: string) {
  await request(
    `https://api.imagekit.io/v1/files/${encodeURIComponent(fileId)}`,
    { method: "DELETE" },
  );
}
