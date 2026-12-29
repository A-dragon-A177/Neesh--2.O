import { Link } from "react-router-dom";
import { BarChart3, Bot, Clapperboard, FileText, Flame, Handshake, LayoutTemplate, MessageSquare, Search, ShieldCheck, Sparkles } from "lucide-react";
import { PageHero } from "@/components/feed/FeedParts";
import { InfoCard, PublicPage } from "@/components/PublicPage";
import { SeoHead } from "@/components/SeoHead";
import SocialProofSection from "@/components/sections/SocialProofSection";
import { Button } from "@/components/ui/button";

const FEATURES = [
  { icon: Flame, title: "Sparks", text: "Post an idea or a problem and get answers from people who know the field." },
  { icon: LayoutTemplate, title: "Spotlight page", text: "A page for your startup that you can share anywhere." },
  { icon: Clapperboard, title: "Pitch videos", text: "A short video that people find while they scroll." },
  { icon: Bot, title: "Your own chatbot", text: "It answers visitors from your page and your documents." },
  { icon: FileText, title: "Documents", text: "Add your notes and files so the chatbot knows your startup." },
  { icon: BarChart3, title: "Your audience", text: "See visits, questions and people who are interested in one place." },
  { icon: Handshake, title: "Huddles", text: "A one to one talk between a founder and an Explorer." },
  { icon: Search, title: "Search", text: "Ask a question and find the Sparks and Spotlights that answer it." },
  { icon: ShieldCheck, title: "Safety", text: "Report or block anyone. You can download or delete your data." },
];

export default function FeaturesPage() {
  return (
    <PublicPage>
      <SeoHead
        title="Sparks, Spotlights, Pitches and Huddles | Neesh AI"
        description="See what you can do on Neesh: post startup ideas, build a startup page, share a pitch video, add a chatbot and talk to people one to one."
        path="/features"
      />
      <PageHero
        card
        icon={Sparkles}
        label="Features"
        title="Everything You Need to"
        accent="Test an Idea"
        text="Post it, hear from people, show it, and meet the ones who want it."
      >
        <Button asChild size="lg">
          <Link to="/onboarding/founder">
            <Flame aria-hidden="true" /> Post a Spark
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link to="/pitches">
            <MessageSquare aria-hidden="true" /> Watch pitches
          </Link>
        </Button>
      </PageHero>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f) => (
          <InfoCard key={f.title} {...f} />
        ))}
      </div>
      <div className="-mx-4 sm:-mx-6 lg:-mx-8">
        <SocialProofSection />
      </div>
    </PublicPage>
  );
}
