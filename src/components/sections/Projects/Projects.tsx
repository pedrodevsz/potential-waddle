import type { Project } from "@/types/portfolio";
import { ProjectCard } from "./ProjectCard";

type ProjectsProps = {
  heading: [string, string];
  projects: Project[];
  state?: "loading" | "error";
};

export function Projects({ heading, projects, state }: ProjectsProps) {
  return (
    <section
      id="projetos"
      className="projects"
      aria-labelledby="projects-title"
    >
      <h2 id="projects-title" className="section-heading projects-heading">
        {heading.join(" ")}
      </h2>
      {state ? (
        <p role={state === "error" ? "alert" : "status"}>
          {state === "error"
            ? "Não foi possível carregar os projetos. Tente novamente mais tarde."
            : "Carregando projetos…"}
        </p>
      ) : projects.length === 0 ? (
        <p>Nenhum projeto publicado por enquanto.</p>
      ) : (
        <div className="project-list">
          {projects.map((project, index) => (
            <ProjectCard
              key={project.id}
              project={project}
              revealDelay={index * 90}
            />
          ))}
        </div>
      )}
    </section>
  );
}
