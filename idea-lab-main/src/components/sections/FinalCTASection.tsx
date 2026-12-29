import { Link } from "react-router-dom";
import { Flame } from "lucide-react";
import { NeeshLogo } from "@/components/NeeshLogo";
import { Button } from "@/components/ui/button";
import { LAST } from "@/content/landing";

// "First start, then make it beautiful" in ten Indian languages.
const LINES = [
  { lang: "hi", text: "पहले शुरू करें, फिर इसे सुंदर बनाएं" },
  { lang: "ta", text: "முதலில் தொடங்குங்கள், பிறகு அதை அழகாக்குங்கள்" },
  { lang: "ml", text: "ആദ്യം ആരംഭിക്കുക, പിന്നീട് മനോഹരമാക്കുക" },
  { lang: "kn", text: "ಮೊದಲು ಪ್ರಾರಂಭಿಸಿ, ನಂತರ ಅದನ್ನು ಸುಂದರಗೊಳಿಸಿ" },
  { lang: "te", text: "ముందు ప్రారంభించండి, ఆపై దానిని అందంగా తీర్చిదిద్దండి" },
  { lang: "bn", text: "প্রথমে শুরু করুন, তারপর এটি সুন্দর করুন" },
  { lang: "mr", text: "आधी सुरुवात करा, मग ते सुंदर बनवा" },
  { lang: "gu", text: "પહેલા શરૂ કરો, પછી તેને સુંદર બનાવો" },
  { lang: "pa", text: "ਪਹਿਲਾਂ ਸ਼ੁਰੂ ਕਰੋ, ਫਿਰ ਇਸਨੂੰ ਸੁੰਦਰ ਬਣਾਓ" },
  { lang: "or", text: "ପ୍ରଥମେ ଆରମ୍ଭ କରନ୍ତୁ, ତାପରେ ଏହାକୁ ସୁନ୍ଦର କରନ୍ତୁ" },
];

export default function FinalCTASection() {
  return (
    <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
      <div className="hero-card rounded-3xl border border-border px-5 py-12 text-center sm:px-10">
        <NeeshLogo size="lg" />
        <h2 className="mt-6 text-balance text-4xl font-extrabold leading-tight tracking-tight md:text-5xl">
          {LAST.title[0]}
          <span className="text-link">{LAST.title[1]}</span>
          {LAST.title[2]}
        </h2>
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{LAST.text}</p>
        <ul className="mx-auto mt-8 grid max-w-5xl gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {LINES.map((l) => (
            <li key={l.lang} lang={l.lang} className="flex items-center justify-center rounded-xl border border-border bg-card p-3 text-sm font-semibold leading-snug">
              {l.text}
            </li>
          ))}
        </ul>
        <Button asChild size="lg" className="mt-8">
          <Link to="/onboarding/founder">
            <Flame aria-hidden="true" /> Post Your First Spark
          </Link>
        </Button>
      </div>
    </section>
  );
}
