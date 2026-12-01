import { Footer } from "@/components/layout/Footer/Footer";
import { Header } from "@/components/layout/Header/Header";
import { About } from "@/components/sections/About/About";
import { Hero } from "@/components/sections/Hero/Hero";
import { Projects } from "@/components/sections/Projects/Projects";
import { PublicProjects } from "@/components/sections/Projects/PublicProjects";
import { portfolioContent } from "@/data/portfolio";

export default function Home() {
  return (
    <div className="page-shell">
      <Header
        identity={portfolioContent.identity}
        navigation={portfolioContent.navigation}
      />
      <main id="inicio">
        <Hero {...portfolioContent.hero} />
        <About {...portfolioContent.about} />
        <Suspense
          fallback={
            <Projects
              heading={portfolioContent.projects.heading}
              projects={[]}
              state="loading"
            />
          }
        >
          <PublicProjects heading={portfolioContent.projects.heading} />
        </Suspense>
      </main>
      <Footer {...portfolioContent.footer} />
    </div>
  );
}

import { Suspense } from "react";
