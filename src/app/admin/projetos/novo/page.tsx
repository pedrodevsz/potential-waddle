import { ProjectForm } from "@/components/admin/ProjectForm";
import { requireAdminPage } from "@/lib/server/auth";

export default async function NewProjectPage() {
  await requireAdminPage();
  return (
    <>
      <h1>Criar projeto</h1>
      <ProjectForm />
    </>
  );
}
