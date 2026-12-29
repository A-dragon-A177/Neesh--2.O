import { Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { LegalPage } from "@/components/legal/LegalPage";
import { Button } from "@/components/ui/button";

/** Public page that Google Play asks for: how to delete an account without the app. */
export default function DeleteAccountPage() {
  return (
    <LegalPage
      icon={Trash2}
      label="Your data"
      title="Delete Your"
      accent="Account"
      text="How to delete your Neesh AI account and what happens to your data."
      seoTitle="Delete your account | Neesh AI"
      path="/delete-account"
      sections={[
        {
          title: "How to do it",
          body: (
            <>
              <ol className="list-decimal space-y-2 pl-5">
                <li>Sign in to Neesh AI on the website or in the app.</li>
                <li>Open Profile settings and go to Account and data.</li>
                <li>Choose Delete my account, type DELETE and confirm.</li>
              </ol>
              <Button asChild>
                <Link to="/login?returnTo=/profile">Sign in to delete</Link>
              </Button>
            </>
          ),
        },
        { title: "What is removed", body: <p>Your profile, Sparks, Spotlights and comments are hidden straight away.</p> },
        { title: "What we keep", body: <p>Only payment records and safety records that the law asks us to keep.</p> },
        {
          title: "Want a copy first?",
          body: <p>In the same place you can download your data before you delete the account.</p>,
        },
        {
          title: "Cannot sign in?",
          body: (
            <p>
              Reset your password on the sign in page, or <Link to="/contact" className="font-semibold text-link hover:underline">contact us</Link>.
            </p>
          ),
        },
      ]}
    />
  );
}
