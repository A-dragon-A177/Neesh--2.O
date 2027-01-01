import { Mail } from "lucide-react";
import { Link } from "react-router-dom";
import { LegalPage } from "@/components/legal/LegalPage";

export default function ContactPage() {
  return (
    <LegalPage
      icon={Mail}
      label="Help"
      title="Contact"
      accent="Neesh"
      text="Ask a question, report a problem or tell us what would make Neesh better."
      seoTitle="Contact Neesh AI"
      path="/contact"
      draft
      sections={[
        { title: "Support", body: <p>[Insert verified support email]</p> },
        { title: "Privacy and safety", body: <p>[Insert verified privacy/grievance officer email]</p> },
        { title: "Registered office", body: <p>[Insert registered address]</p> },
        {
          title: "Quick answers",
          body: (
            <p>
              Look at the <Link to="/explorer-faq" className="font-semibold text-link hover:underline">questions and answers</Link>, or see how to{" "}
              <Link to="/delete-account" className="font-semibold text-link hover:underline">delete your account</Link>.
            </p>
          ),
        },
      ]}
    />
  );
}
