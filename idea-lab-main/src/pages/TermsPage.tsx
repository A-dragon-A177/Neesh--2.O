import Navbar from "@/components/Navbar";
import FooterSection from "@/components/sections/FooterSection";
import { SeoHead } from "@/components/SeoHead";

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-white text-slate-950 flex flex-col">
      <SeoHead
        title="Terms of Service — Neesh AI"
        description="Draft terms of service for Neesh AI."
        canonicalUrl="https://neeshglobal.com/terms"
      />
      <Navbar />
      <main className="flex-1 pt-24 pb-16 px-4 sm:px-6 max-w-3xl mx-auto w-full space-y-6">
        <div className="inline-block px-3 py-1 rounded-sm bg-amber-100 border border-amber-300 text-amber-900 text-xs font-extrabold uppercase tracking-wider">
          Draft: needs lawyer review
        </div>
        <h1 className="text-3xl font-extrabold text-slate-950">Terms of Service</h1>
        <p className="text-sm text-slate-700 leading-relaxed">
          These draft terms govern participation on Neesh as a founder, Explorer, or visitor. Have qualified legal counsel finalize jurisdiction, dispute, tax, and payment terms prior to launch.
        </p>
        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="text-lg font-bold text-slate-950">Community Safety</h2>
          <p>Spam, harassment, impersonation, fake reviews, and attempts to manipulate grades or Huddles may lead to warnings, pauses, or bans. Affected users can view cases and submit a 14-day appeal at /cases.</p>
        </section>
        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="text-lg font-bold text-slate-950">Paid Services</h2>
          <p>Paid Huddles remain disabled unless explicitly enabled after payment gateway verification. [Insert refund, fee, GST, and TDS language approved by counsel.]</p>
        </section>
        <section className="space-y-2 text-sm text-slate-700 leading-relaxed">
          <h2 className="text-lg font-bold text-slate-950">Legal Entity Details</h2>
          <p>[Insert registered company legal name, CIN/GST details, and governing law jurisdiction prior to launch.]</p>
        </section>
      </main>
      <FooterSection />
    </div>
  );
}
