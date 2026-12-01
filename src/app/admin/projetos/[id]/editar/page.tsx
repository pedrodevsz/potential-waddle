import Link from "next/link";
import { redirect } from "next/navigation";
import { ProjectForm } from "@/components/admin/ProjectForm";
import { requireAdminPage } from "@/lib/server/auth";
import { ProjectNotFoundError, UnauthorizedError } from "@/lib/server/errors";
import { getAdminProject } from "@/lib/server/projects";

export default async function EditProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminPage();
  const { id } = await params;
  try {
    const project = await getAdminProject(id);
    return (
      <>
        <h1>Editar projeto</h1>
        <ProjectForm initial={project} />
      </>
    );
  } catch (error) {
    if (error instanceof UnauthorizedError)
      redirect("/login?error=access_denied");
    return (
      <>
        <h1>Editar projeto</h1>
        <p role="alert">
          {error instanceof ProjectNotFoundError
            ? error.message
            : "Não foi possível carregar este projeto."}
        </p>
        <Link href="/admin">Voltar à lista</Link>
      </>
    );
  }
}
