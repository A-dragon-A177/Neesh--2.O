import { Scale } from "lucide-react";
import { LegalPage } from "@/components/legal/LegalPage";

export default function TermsPage() {
  return (
    <LegalPage
      icon={Scale}
      label="Rules"
      title="Terms of"
      accent="Service"
      text="The rules for using Neesh as a founder, Explorer or visitor."
      seoTitle="Terms of Service | Neesh AI"
      path="/terms"
      draft
      sections={[
        {
          title: "Before launch",
          body: <p>These draft terms govern participation on Neesh as a founder, Explorer, or visitor. Have qualified legal counsel finalize jurisdiction, dispute, tax, and payment terms prior to launch.</p>,
        },
        {
          title: "Community safety",
          body: <p>Spam, harassment, impersonation, fake reviews, and attempts to manipulate grades or Huddles may lead to warnings, pauses, or bans. Affected users can view cases and submit a 14-day appeal at /cases.</p>,
        },
        {
          title: "Paid services",
          body: <p>Paid Huddles remain disabled unless explicitly enabled after payment gateway verification. [Insert refund, fee, GST, and TDS language approved by counsel.]</p>,
        },
        {
          title: "Legal entity details",
          body: <p>[Insert registered company legal name, CIN/GST details, and governing law jurisdiction prior to launch.]</p>,
        },
      ]}
    />
  );
}
