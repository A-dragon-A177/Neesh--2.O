import Navbar from "../components/Navbar";
import FinalCTASection from "../components/sections/FinalCTASection";
import FooterSection from "../components/sections/FooterSection";
import HeroSection from "../components/sections/HeroSection";
import HowItWorksV19Section from "../components/sections/HowItWorksV19Section";
import LiveSparksSection from "../components/sections/LiveSparksSection";
import QuestionsSection from "../components/sections/QuestionsSection";
import SocialProofSection from "../components/sections/SocialProofSection";
import WhatIsSection from "../components/sections/WhatIsSection";
import { useSeo } from "../components/SeoHead";
import LandingWorkspace from "../components/workspace/LandingWorkspace";
import { useAuth } from "../hooks/useAuth";

function Index() {
  const { user } = useAuth();
  useSeo({
    title: "Neesh AI: The Social App for Startups",
    description: "Neesh is a social app for startups. Post an idea, share a short pitch video and hear from people who know the market. Posting is free.",
    path: "/",
  });
  return (
    <div className="page-grid bg-background text-foreground">
      <Navbar />
      <main>
        <HeroSection />
        {user && <LandingWorkspace />}
        <WhatIsSection />
        <LiveSparksSection />
        <HowItWorksV19Section />
        <SocialProofSection />
        <QuestionsSection />
        <FinalCTASection />
      </main>
      <FooterSection />
    </div>
  );
}

export default Index;
