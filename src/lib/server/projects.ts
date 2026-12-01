import "server-only";
import { ObjectId, type WithId } from "mongodb";
import { cacheLife, cacheTag } from "next/cache";
import {
  type ProjectInput,
  type ProjectRecord,
  projectIdSchema,
  projectInputSchema,
} from "@/lib/projects/schema";
import { requireAdmin } from "./auth";
import { ProjectNotFoundError } from "./errors";
import { getDatabase } from "./mongodb";
import { deleteManagedProject, saveManagedProject } from "./project-uploads";

type Fields = ProjectInput & { createdAt: Date; updatedAt: Date };
export const PROJECTS_TAG = "portfolio-projects";

async function collection() {
  return (await getDatabase()).collection<Fields>("projects");
}

function editable(input: unknown): ProjectInput {
  const parsed = projectInputSchema.parse(input);
  return {
    title: parsed.title,
    images: parsed.images.map(({ id, src, alt, fileId }) => ({
      id,
      src,
      alt,
      ...(fileId ? { fileId } : {}),
    })),
    repositoryUrl: parsed.repositoryUrl,
    technologies: [...parsed.technologies],
  };
}

function toRecord(document: WithId<Fields>): ProjectRecord {
  const values = editable({
    title: document.title,
    images: document.images,
    repositoryUrl: document.repositoryUrl,
    technologies: document.technologies,
  });
  if (
    !(document.createdAt instanceof Date) ||
    !(document.updatedAt instanceof Date) ||
    !Number.isFinite(document.createdAt.getTime()) ||
    !Number.isFinite(document.updatedAt.getTime())
  )
    throw new Error("Registro de projeto inválido.");
  return {
    ...values,
    id: document._id.toHexString(),
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
  };
}

/** Intentionally public: contains only the fields displayed in the portfolio. */
export async function listPublicProjects(): Promise<ProjectRecord[]> {
  "use cache";
  cacheTag(PROJECTS_TAG);
  cacheLife({ stale: 0, revalidate: 60, expire: 300 });
  try {
    return (
      await (
        await collection()
      )
        .find({})
        .sort({ createdAt: -1, _id: -1 })
        .toArray()
    ).map((document) => {
      const project = toRecord(document);
      return {
        ...project,
        images: project.images.map(({ id, src, alt }) => ({ id, src, alt })),
      };
    });
  } catch {
    throw new Error("Consulta pública de projetos indisponível.");
  }
}

export async function listAdminProjects(): Promise<ProjectRecord[]> {
  await requireAdmin();
  return (
    await (
      await collection()
    )
      .find({})
      .sort({ createdAt: -1, _id: -1 })
      .toArray()
  ).map(toRecord);
}

export async function getAdminProject(id: string): Promise<ProjectRecord> {
  await requireAdmin();
  const _id = new ObjectId(projectIdSchema.parse(id));
  const document = await (await collection()).findOne({ _id });
  if (!document) throw new ProjectNotFoundError();
  return toRecord(document);
}

export async function createAdminProject(
  input: unknown,
  draftId?: string,
): Promise<string> {
  return saveManagedProject(null, input, draftId);
}

export async function updateAdminProject(
  id: string,
  input: unknown,
  draftId?: string,
): Promise<string> {
  return saveManagedProject(id, input, draftId);
}

export async function deleteAdminProject(
  id: string,
  expectedTitle: string,
): Promise<void> {
  await deleteManagedProject(id, expectedTitle);
}
