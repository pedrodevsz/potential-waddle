import type { PortfolioContent } from "@/types/portfolio";

export const portfolioContent = {
  identity: "Pedro",
  navigation: [
    { id: "about", label: "Sobre", href: "#sobre" },
    { id: "projects", label: "Projetos", href: "#projetos" },
    { id: "contact", label: "Vamos conversar ↗", href: "#contato" },
  ],
  hero: { eyebrow: "Desenvolvedor web", title: ["Pedro", "dev", "web"] },
  about: {
    text: "Olá, aqui estão alguns dos meus projetos. Sou brasileiro e desenvolvo software desde 2022. Falo inglês e um pouco de francês. Gosto muito de tecnologia e acredito que pequenos movimentos diários levam o ser humano ao seu grande objetivo.",
    flagAfter: "Sou brasileiro",
    technologies: ["JavaScript", "Next.js", "Java", "Spring Boot"],
  },
  projects: {
    heading: ["Projetos", "selecionados"],
    items: [
      {
        id: "demonstrative-finance",
        images: [], // Sem imagens reais: mantém a prévia demonstrativa.
        title: "Projeto demonstrativo 01",
        description: "Aplicação web · Conceito",
        variant: "finance",
        previewBrand: "Finanças",
        previewTitle: "Controle suas finanças com simplicidade",
      },
      {
        id: "demonstrative-editorial",
        images: [],
        title: "Projeto demonstrativo 02",
        description: "Website · Conceito",
        variant: "editorial",
        previewBrand: "Caderno",
        previewTitle: "Lugares, histórias e perspectivas",
      },
    ],
  },
  footer: {
    heading: "Vamos criar algo juntos?",
    contactLabel: "Entre em contato",
    socialLinks: [
      {
        label: "LinkedIn",
        href: "https://www.linkedin.com/in/pedroenriqueps",
      },
      { label: "GitHub", href: "https://github.com/pedrodevsz" },
      { label: "E-mail", href: "mailto:pedrodevs25@gmail.com" },
    ],
  },
} satisfies PortfolioContent;
