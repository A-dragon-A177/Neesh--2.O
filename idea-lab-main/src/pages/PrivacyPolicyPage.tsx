import Navbar from "@/components/Navbar";
import FooterSection from "@/components/sections/FooterSection";
import { SeoHead } from "@/components/SeoHead";

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col">
      <SeoHead
        title="Privacy Policy — Neesh AI"
        description="Draft privacy policy for Neesh AI."
        canonicalUrl="https://neeshglobal.com/privacy"
      />
      <Navbar />
      <main className="flex-1 pt-24 pb-16 px-4 sm:px-6 max-w-3xl mx-auto w-full space-y-6">
        <div className="inline-block px-3 py-1 rounded-sm bg-amber-100 border border-amber-300 text-amber-900 text-xs font-extrabold uppercase tracking-wider">
          Draft: needs lawyer review
        </div>
        <h1 className="text-3xl font-extrabold text-slate-950">Privacy Policy</h1>
        <p className="text-sm text-slate-700 leading-relaxed">
          This placeholder outlines how Neesh handles account, Spark, Spotlight, and interaction data. Replace with legal counsel-approved terms before public launch.
        </p>
        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="text-lg font-bold text-slate-950">Information Collected</h2>
          <p>Account email, display name, optional bio/profile image, Sparks, comments, Spotlights, uploaded Knowledge Base content, and Huddle records.</p>
        </section>
        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="text-lg font-bold text-slate-950">Data Controls</h2>
          <p>Signed-in users can export their data as JSON or delete their account from Profile Settings. Deleting an account hides profile, Sparks, Spotlights, and comments immediately, retaining only legally required payment and safety/ban records.</p>
        </section>
        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="text-lg font-bold text-slate-950">Legal Entity &amp; Contact</h2>
          <p>[Insert registered company legal name, address, and privacy contact email prior to launch.]</p>
        </section>
      </main>
      <FooterSection />
    </div>
  );
}
