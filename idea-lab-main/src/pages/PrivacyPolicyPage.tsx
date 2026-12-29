import { Lock } from "lucide-react";
import { LegalPage } from "@/components/legal/LegalPage";

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      icon={Lock}
      label="Your data"
      title="Privacy"
      accent="Policy"
      text="What Neesh keeps about you, and how you control it."
      seoTitle="Privacy Policy | Neesh AI"
      path="/privacy"
      draft
      sections={[
        {
          title: "Before launch",
          body: <p>This placeholder outlines how Neesh handles account, Spark, Spotlight, and interaction data. Replace with legal counsel-approved terms before public launch.</p>,
        },
        {
          title: "Information collected",
          body: <p>Account email, display name, optional bio/profile image, Sparks, comments, Spotlights, uploaded Knowledge Base content, and Huddle records.</p>,
        },
        {
          title: "Data controls",
          body: <p>Signed-in users can export their data as JSON or delete their account from Profile Settings. Deleting an account hides profile, Sparks, Spotlights, and comments immediately, retaining only legally required payment and safety/ban records.</p>,
        },
        {
          title: "Legal entity and contact",
          body: <p>[Insert registered company legal name, address, and privacy contact email prior to launch.]</p>,
        },
      ]}
    />
  );
}
