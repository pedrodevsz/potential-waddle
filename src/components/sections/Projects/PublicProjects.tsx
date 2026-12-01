import { connection } from "next/server";
import { listPublicProjects } from "@/lib/server/projects";
import { Projects } from "./Projects";

export async function PublicProjects({
  heading,
}: {
  heading: [string, string];
}) {
  await connection();
  try {
    const projects = await listPublicProjects();
    return <Projects heading={heading} projects={projects} />;
  } catch {
    return <Projects heading={heading} projects={[]} state="error" />;
  }
}
