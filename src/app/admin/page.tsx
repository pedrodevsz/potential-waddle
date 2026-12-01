import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DeleteProjectButton } from "@/components/admin/DeleteProjectButton";
import { UploadCleanup } from "@/components/admin/UploadCleanup";
import type { ProjectRecord } from "@/lib/projects/schema";
import { requireAdminPage } from "@/lib/server/auth";
import { UnauthorizedError } from "@/lib/server/errors";
import { listAdminProjects } from "@/lib/server/projects";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  await requireAdminPage();
  const { notice } = await searchParams;
  let projects: ProjectRecord[];
  try {
    projects = await listAdminProjects();
  } catch (error) {
    if (error instanceof UnauthorizedError)
      redirect("/login?error=access_denied");
    return (
      <>
        <h1>Projetos</h1>
        <p role="alert">
          Não foi possível carregar os projetos. Nenhum dado foi substituído.
        </p>
        <Link href="/admin">Tentar novamente</Link>
      </>
    );
  }
  return (
    <>
      <h1>Projetos</h1>
      {notice === "saved" && (
        <output className="admin-status">
          Projeto salvo. O portfólio foi atualizado.
        </output>
      )}
      {notice === "deleted" && (
        <output className="admin-status">
          Projeto excluído. O portfólio foi atualizado.
        </output>
      )}
      <Link className="admin-button admin-primary" href="/admin/projetos/novo">
        Criar projeto
      </Link>
      <UploadCleanup />
      {projects.length === 0 ? (
        <p>
          Nenhum projeto cadastrado. Crie o primeiro projeto para publicá-lo no
          portfólio.
        </p>
      ) : (
        <ul className="admin-project-list">
          {projects.map((project) => (
            <li key={project.id}>
              <article className="admin-project-card">
                <Image
                  className="admin-cover"
                  src={project.images[0].src}
                  alt={project.images[0].alt}
                  width={256}
                  height={160}
                  unoptimized
                />
                <div className="admin-project-copy">
                  <h2>{project.title}</h2>
                  <p>{project.technologies.join(" · ")}</p>
                  <p className="admin-hint">
                    Atualizado em{" "}
                    <time dateTime={project.updatedAt}>
                      {new Date(project.updatedAt).toLocaleDateString("pt-BR", {
                        timeZone: "America/Sao_Paulo",
                      })}
                    </time>
                  </p>
                  <div className="admin-actions">
                    <Link
                      className="admin-button"
                      href={`/admin/projetos/${project.id}/editar`}
                      aria-label={`Editar ${project.title}`}
                    >
                      Editar
                    </Link>
                    <DeleteProjectButton
                      id={project.id}
                      title={project.title}
                    />
                  </div>
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
