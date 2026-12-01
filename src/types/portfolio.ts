export type NavigationItem = {
  id: string;
  label: string;
  href: `#${string}`;
};

export type ProjectVariant = "finance" | "editorial";

export type ProjectImage = {
  id: string;
  src: string;
  alt: string;
  fileId?: string;
};

export type Project = {
  id: string;
  title: string;
  description?: string;
  variant?: ProjectVariant;
  previewBrand?: string;
  previewTitle?: string;
  images?: ProjectImage[];
  repositoryUrl?: string;
  technologies?: string[];
};

export type PortfolioContent = {
  identity: string;
  navigation: NavigationItem[];
  hero: { eyebrow: string; title: [string, string, string] };
  about: { text: string; flagAfter?: string; technologies: string[] };
  projects: { heading: [string, string]; items: Project[] };
  footer: {
    heading: string;
    contacts: { kind: "linkedin" | "github"; label: string; href: string }[];
    contactNote?: string;
    signature?: string;
  };
};
