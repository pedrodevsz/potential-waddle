import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { ObjectId } from "mongodb";
import { z } from "zod";
import {
  type ProjectInput,
  projectIdSchema,
  projectInputSchema,
} from "@/lib/projects/schema";
import { detectImage, UploadError } from "@/lib/projects/upload";
import { requireAdmin } from "./auth";
import { ProjectNotFoundError } from "./errors";
import { deleteImage, findUploadedImage, uploadImage } from "./imagekit";
import { getDatabase, getMongoClient } from "./mongodb";

const uuid = z.string().uuid();
const imageId = projectInputSchema.shape.images.element.shape.id;
const manifestSchema = z
  .array(imageId)
  .min(1)
  .max(5)
  .refine((ids) => new Set(ids).size === ids.length);
const DAY = 86400000;
type Draft = {
  _id: string;
  owner: string;
  projectId: string | null;
  slots: string[];
  removed: string[];
  expiresAt: Date;
  revision: number;
  saved: boolean;
  savedProjectId?: string;
  savedDigest?: string;
};
type Upload = {
  _id: string;
  owner: string;
  draftId: string;
  imageId: string;
  name: string;
  tag: string;
  state:
    | "uploading"
    | "ready"
    | "attached"
    | "discarded"
    | "deleting"
    | "retained"
    | "deleted";
  fileId?: string;
  src?: string;
  expiresAt: Date;
  leaseUntil: Date;
  revision: number;
};
async function tables() {
  const db = await getDatabase();
  return {
    drafts: db.collection<Draft>("projectUploadDrafts"),
    uploads: db.collection<Upload>("projectUploads"),
    projects: db.collection<
      ProjectInput & { createdAt: Date; updatedAt: Date }
    >("projects"),
  };
}

export async function createUploadDraft(projectId: string | null) {
  const owner = await requireAdmin();
  const { projects, drafts } = await tables();
  let slots: string[] = [];
  if (projectId !== null) {
    const project = await projects.findOne({
      _id: new ObjectId(projectIdSchema.parse(projectId)),
    });
    if (!project) throw new ProjectNotFoundError();
    slots = project.images.map((image) => image.id);
  }
  const _id = randomUUID();
  await drafts.insertOne({
    _id,
    owner,
    projectId,
    slots,
    removed: [],
    saved: false,
    expiresAt: new Date(Date.now() + DAY),
    revision: 0,
  });
  return _id;
}

export async function receiveProjectImage(
  draftId: string,
  id: string,
  manifest: unknown,
  bytes: Uint8Array,
) {
  const owner = await requireAdmin();
  uuid.parse(draftId);
  imageId.parse(id);
  const slots = manifestSchema.parse(manifest);
  if (!slots.includes(id))
    throw new UploadError("A imagem não está no formulário.");
  const mime = detectImage(bytes);
  const { drafts, uploads } = await tables();
  const session = getMongoClient().client.startSession();
  let upload: Upload | undefined;
  try {
    await session.withTransaction(async () => {
      const draft = await drafts.findOne(
        { _id: draftId, owner, saved: false, expiresAt: { $gt: new Date() } },
        { session },
      );
      if (!draft || draft.removed.includes(id))
        throw new UploadError(
          "Este envio foi cancelado ou expirou. Reabra o formulário.",
        );
      const active = await uploads
        .find({ draftId, state: { $in: ["uploading", "ready"] } }, { session })
        .toArray();
      if (active.some((item) => !slots.includes(item.imageId)))
        throw new UploadError(
          "Remova os uploads anteriores antes de enviar novas imagens.",
        );
      const existing = active.find((item) => item.imageId === id);
      if (existing?.state === "ready") {
        upload = existing;
        return;
      }
      if (existing && existing.leaseUntil > new Date())
        throw new UploadError(
          "Este envio ainda está sendo processado. Aguarde até 90 segundos e tente novamente.",
        );
      await drafts.updateOne(
        { _id: draftId, owner },
        { $set: { slots }, $inc: { revision: 1 } },
        { session },
      );
      if (existing) {
        upload = { ...existing, leaseUntil: new Date(Date.now() + 90000) };
        await uploads.updateOne(
          { _id: existing._id },
          { $set: { leaseUntil: upload.leaseUntil }, $inc: { revision: 1 } },
          { session },
        );
      } else {
        const _id = randomUUID();
        const extension = mime === "image/jpeg" ? "jpg" : mime.split("/")[1];
        upload = {
          _id,
          owner,
          draftId,
          imageId: id,
          name: `${_id}.${extension}`,
          tag: `portfolio-upload-${_id}`,
          state: "uploading",
          expiresAt: draft.expiresAt,
          leaseUntil: new Date(Date.now() + 90000),
          revision: 0,
        };
        await uploads.insertOne(upload, { session });
      }
    });
  } finally {
    await session.endSession();
  }
  if (!upload) throw new UploadError("Não foi possível reservar o envio.");
  const record = upload as Upload;
  if (record.state === "ready")
    return { fileId: record.fileId as string, src: record.src as string };
  // The durable intent exists before contacting ImageKit, including when the response is lost.
  const asset =
    (await findUploadedImage(record.name, record.tag)) ??
    (await uploadImage(bytes, mime, record.name, record.tag));
  const updated = await uploads.findOneAndUpdate(
    { _id: record._id, owner, state: "uploading" },
    {
      $set: { ...asset, state: "ready", leaseUntil: new Date(0) },
      $inc: { revision: 1 },
    },
    { returnDocument: "after" },
  );
  if (!updated) {
    // A removal raced the request. Keep the durable deletion intent; cleanup owns deletion.
    await uploads.updateOne(
      { _id: record._id, state: "discarded" },
      { $set: { ...asset, leaseUntil: new Date(0) } },
    );
    await cleanupProjectUploads();
    throw new UploadError("Envio cancelado.");
  }
  return asset;
}

export async function discardProjectUpload(draftId: string, id: string) {
  const owner = await requireAdmin();
  uuid.parse(draftId);
  imageId.parse(id);
  const { drafts, uploads } = await tables();
  const session = getMongoClient().client.startSession();
  try {
    await session.withTransaction(async () => {
      const draft = await drafts.findOne(
        { _id: draftId, owner, saved: false },
        { session },
      );
      if (!draft)
        throw new UploadError(
          "O formulário já foi salvo ou não está disponível.",
        );
      await drafts.updateOne(
        { _id: draftId, owner },
        {
          $addToSet: { removed: id },
          $pull: { slots: id },
          $inc: { revision: 1 },
        },
        { session },
      );
      await uploads.updateMany(
        { draftId, owner, imageId: id, state: { $in: ["uploading", "ready"] } },
        {
          $set: { state: "discarded", expiresAt: new Date(0) },
          $inc: { revision: 1 },
        },
        { session },
      );
    });
  } finally {
    await session.endSession();
  }
  await cleanupProjectUploads();
  const remaining = await uploads.findOne({
    draftId,
    owner,
    imageId: id,
    state: { $nin: ["deleted", "retained"] },
    leaseUntil: { $lte: new Date() },
  });
  if (remaining)
    throw new UploadError(
      "A remoção está pendente no ImageKit. Tente remover novamente.",
    );
}

/** Save and claim uploads atomically. No browser fileId is trusted without this ledger. */
export async function saveManagedProject(
  projectId: string | null,
  input: unknown,
  draftId?: string,
) {
  const owner = await requireAdmin();
  const parsed = projectInputSchema.parse(input);
  const values: ProjectInput = {
    title: parsed.title,
    repositoryUrl: parsed.repositoryUrl,
    technologies: [...parsed.technologies],
    images: parsed.images.map(({ id, src, alt, fileId }) => ({
      id,
      src,
      alt,
      ...(fileId ? { fileId } : {}),
    })),
  };
  const _id =
    projectId === null
      ? new ObjectId()
      : new ObjectId(projectIdSchema.parse(projectId));
  if (draftId) uuid.parse(draftId);
  const digest = createHash("sha256")
    .update(JSON.stringify(values))
    .digest("hex");
  let savedId = _id.toHexString();
  const { drafts, uploads, projects } = await tables();
  const session = getMongoClient().client.startSession();
  try {
    await session.withTransaction(async () => {
      const previous =
        projectId === null
          ? null
          : await projects.findOne({ _id }, { session });
      if (projectId && !previous) throw new ProjectNotFoundError();
      const draft = draftId
        ? await drafts.findOne(
            {
              _id: draftId,
              owner,
              projectId,
              expiresAt: { $gt: new Date() },
            },
            { session },
          )
        : null;
      if (draftId && !draft)
        throw new UploadError(
          "O formulário de imagens expirou ou já foi salvo. Reabra o projeto.",
        );
      if (draft?.saved) {
        if (draft.savedProjectId && draft.savedDigest === digest) {
          savedId = draft.savedProjectId;
          return;
        }
        throw new UploadError(
          "O salvamento anterior já foi confirmado. Volte à lista e reabra o projeto para continuar editando.",
        );
      }
      if (draft) {
        const pending = await uploads
          .find({ draftId, owner, state: "uploading" }, { session })
          .toArray();
        if (pending.length)
          throw new UploadError(
            "Aguarde ou remova todos os envios pendentes antes de salvar.",
          );
      }
      for (const image of values.images) {
        const asset = await uploads.findOne(
          {
            $or: [
              { src: image.src },
              ...(image.fileId ? [{ fileId: image.fileId }] : []),
            ],
          },
          { session },
        );
        if (!asset) {
          if (image.fileId)
            throw new UploadError(
              "A imagem não pertence a um upload autorizado.",
            );
          continue; // Existing external HTTPS URLs remain supported.
        }
        const existing = previous?.images.some(
          (item) =>
            item.id === image.id &&
            item.src === asset.src &&
            item.fileId === asset.fileId,
        );
        const newlyUploaded =
          draft &&
          asset.owner === owner &&
          asset.draftId === draftId &&
          asset.imageId === image.id &&
          asset.state === "ready";
        if (
          asset.src !== image.src ||
          (image.fileId && asset.fileId !== image.fileId) ||
          !["ready", "attached", "retained"].includes(asset.state) ||
          (image.fileId && !existing && !newlyUploaded) ||
          (asset.state === "ready" && !newlyUploaded)
        )
          throw new UploadError(
            "A imagem não está disponível para este projeto. Reenvie o arquivo.",
          );
        await uploads.updateOne(
          { _id: asset._id },
          { $set: { state: "attached" }, $inc: { revision: 1 } },
          { session },
        );
      }
      const now = new Date();
      if (previous)
        await projects.updateOne(
          { _id },
          { $set: { ...values, updatedAt: now } },
          { session },
        );
      else
        await projects.insertOne(
          { _id, ...values, createdAt: now, updatedAt: now },
          { session },
        );
      if (draftId) {
        await drafts.updateOne(
          { _id: draftId, owner },
          {
            $set: { saved: true, savedProjectId: savedId, savedDigest: digest },
            $inc: { revision: 1 },
          },
          { session },
        );
        await uploads.updateMany(
          { draftId, owner, state: "ready" },
          { $set: { state: "discarded", expiresAt: new Date(0) } },
          { session },
        );
      }
      // Reference checks during cleanup protect assets still used by other projects.
      for (const image of previous?.images ?? []) {
        if (!values.images.some((next) => next.src === image.src))
          await uploads.updateMany(
            { src: image.src, state: "attached" },
            {
              $set: { state: "retained", expiresAt: new Date(0) },
              $inc: { revision: 1 },
            },
            { session },
          );
      }
    });
  } finally {
    await session.endSession();
  }
  // Cleanup is separate: a provider failure must never report a committed project as unsaved.
  return savedId;
}

export async function deleteManagedProject(id: string, expectedTitle: string) {
  await requireAdmin();
  const _id = new ObjectId(projectIdSchema.parse(id));
  const title = projectInputSchema.shape.title.parse(expectedTitle);
  const { projects, uploads } = await tables();
  const session = getMongoClient().client.startSession();
  try {
    await session.withTransaction(async () => {
      const previous = await projects.findOne({ _id, title }, { session });
      if (!previous) throw new ProjectNotFoundError();
      await projects.deleteOne({ _id, title }, { session });
      await uploads.updateMany(
        {
          src: { $in: previous.images.map((image) => image.src) },
          state: { $in: ["attached", "retained"] },
        },
        {
          $set: {
            state: "retained",
            expiresAt: new Date(0),
            leaseUntil: new Date(0),
          },
          $inc: { revision: 1 },
        },
        { session },
      );
    });
  } finally {
    await session.endSession();
  }
}

/** Bounded, resumable cleanup after admin mutations or by explicit request. */
export async function cleanupProjectUploads(batchSize = 5) {
  const owner = await requireAdmin();
  const limit = z.number().int().min(1).max(5).parse(batchSize);
  const { uploads, projects, drafts } = await tables();
  const now = new Date();
  const candidates = await uploads
    .find({
      owner,
      state: {
        $in: ["uploading", "ready", "discarded", "retained", "deleting"],
      },
      expiresAt: { $lte: now },
      leaseUntil: { $lte: now },
    })
    .limit(limit)
    .toArray();
  let deleted = 0;
  let failed = 0;
  for (const candidate of candidates) {
    try {
      const claimed = await uploads.findOneAndUpdate(
        {
          _id: candidate._id,
          revision: candidate.revision,
          leaseUntil: { $lte: now },
        },
        {
          $set: { state: "deleting", leaseUntil: new Date(Date.now() + 90000) },
          $inc: { revision: 1 },
        },
        { returnDocument: "after" },
      );
      if (!claimed) continue;
      const referenced = await projects.findOne({
        $or: [
          { "images.src": claimed.src ?? "" },
          ...(claimed.fileId ? [{ "images.fileId": claimed.fileId }] : []),
        ],
      });
      if (referenced) {
        await uploads.updateOne(
          { _id: claimed._id, state: "deleting" },
          {
            $set: { state: "retained", leaseUntil: new Date(Date.now() + DAY) },
          },
        );
        continue;
      }
      const asset = claimed.fileId
        ? { fileId: claimed.fileId }
        : await findUploadedImage(claimed.name, claimed.tag);
      if (asset) await deleteImage(asset.fileId);
      await uploads.updateOne(
        { _id: claimed._id, state: "deleting" },
        {
          $set: { state: "deleted", leaseUntil: new Date(0) },
          $inc: { revision: 1 },
        },
      );
      deleted++;
    } catch {
      failed++;
      // Keep the durable record for a subsequent attempt; never silently forget an orphan.
    }
  }
  await drafts.deleteMany({
    owner,
    expiresAt: { $lte: new Date(Date.now() - 7 * DAY) },
  });
  return {
    deleted,
    failed,
    more: await uploads.countDocuments({
      owner,
      state: {
        $in: ["discarded", "deleting", "retained", "uploading", "ready"],
      },
      expiresAt: { $lte: now },
    }),
  };
}
