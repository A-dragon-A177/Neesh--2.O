import Navbar from "@/components/Navbar";
import FooterSection from "@/components/sections/FooterSection";
import { SeoHead } from "@/components/SeoHead";

export default function ContactPage() {
  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col">
      <SeoHead
        title="Contact — Neesh AI"
        description="Contact Neesh AI support and safety teams."
        canonicalUrl="https://neeshglobal.com/contact"
      />
      <Navbar />
      <main className="flex-1 pt-24 pb-16 px-4 sm:px-6 max-w-3xl mx-auto w-full space-y-6">
        <div className="inline-block px-3 py-1 rounded-sm bg-amber-100 border border-amber-300 text-amber-900 text-xs font-extrabold uppercase tracking-wider">
          Draft: needs lawyer review
        </div>
        <h1 className="text-3xl font-extrabold text-slate-950">Contact Neesh</h1>
        <p className="text-sm text-slate-700 leading-relaxed">
          Support, privacy, and safety contact details should be inserted here before public launch.
        </p>
        <section className="p-5 rounded-sm border border-slate-200 bg-slate-50 space-y-2 text-sm text-slate-700">
          <p><strong>Support Email:</strong> [Insert verified support email]</p>
          <p><strong>Privacy &amp; Safety Email:</strong> [Insert verified privacy/grievance officer email]</p>
          <p><strong>Registered Office:</strong> [Insert registered address]</p>
        </section>
      </main>
      <FooterSection />
    </div>
  );
}
