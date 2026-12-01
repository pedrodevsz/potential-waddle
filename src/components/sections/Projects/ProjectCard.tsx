import { Reveal } from "@/components/reveal";
import { validateProjectImages } from "@/lib/project-images";
import type { Project } from "@/types/portfolio";
import { ProjectGallery } from "./ProjectGallery";

type ProjectCardProps = { project: Project; revealDelay: number };

export function ProjectCard({ project, revealDelay }: ProjectCardProps) {
  const images = validateProjectImages(project.images);

  return (
    <Reveal as="article" className="project-card" delay={revealDelay}>
      {images.length > 0 ? (
        <ProjectGallery
          key={JSON.stringify(images.map((image) => image.id))}
          images={images}
          title={project.title}
        />
      ) : (
        <div
          className={`project-visual project-visual-${project.variant}`}
          role="img"
          aria-label={`Placeholder substituível para ${project.title}`}
        >
          <div className="mock-browser" aria-hidden="true">
            <div className="mock-nav">
              <span>{project.previewBrand}</span>
              <i />
              <i />
              <i />
            </div>
            <strong>{project.previewTitle}</strong>
            <span className="mock-placeholder">
              Imagem do projeto a fornecer
            </span>
          </div>
        </div>
      )}
      <div className="project-copy">
        <h3>{project.title}</h3>
        {project.description && <p>{project.description}</p>}
        {!!project.technologies?.length && (
          <ul
            className="project-technologies"
            aria-label="Tecnologias do projeto"
          >
            {project.technologies.map((technology) => (
              <li key={technology}>{technology}</li>
            ))}
          </ul>
        )}
        {project.repositoryUrl && (
          <a
            className="project-repository"
            href={project.repositoryUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Ver repositório <span aria-hidden="true">↗</span>
          </a>
        )}
      </div>
    </Reveal>
  );
}
