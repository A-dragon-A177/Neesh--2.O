import { Link } from "react-router-dom";
import { NeeshLogo } from "@/components/NeeshLogo";
import { FOOTER_LINE } from "@/content/landing";
import { isStoreApp } from "@/lib/platform";

const NAV_LINKS = {
  Neesh: [
    { label: "For founders", to: "/for-founders" },
    { label: "For Explorers", to: "/for-explorers" },
    { label: "Features", to: "/features" },
    ...(isStoreApp() ? [] : [{ label: "Pricing", to: "/pricing" }]),
  ],
  Explore: [
    { label: "Sparks", to: "/sparks" },
    { label: "Spotlights", to: "/spotlight" },
    { label: "Pitches", to: "/pitches" },
    { label: "Explorers", to: "/explorers" },
    { label: "Search", to: "/search" },
    { label: "Questions", to: "/explorer-faq" },
  ],
  Help: [
    { label: "Contact", to: "/contact" },
    { label: "Privacy", to: "/privacy" },
    { label: "Terms", to: "/terms" },
    { label: "Delete account", to: "/delete-account" },
  ],
};

/** `onDark` is for the dark home page. */
export default function FooterSection({ onDark = false }: { onDark?: boolean }) {
  return (
    <footer className="border-t border-border bg-card px-4 pb-8 pt-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:grid-cols-5">
          <div className="col-span-2 sm:col-span-3 lg:col-span-2">
            <NeeshLogo size="md" onDark={onDark} className="justify-start" />
            <p className="mt-3 max-w-xs text-[15px] leading-relaxed text-muted-foreground">{FOOTER_LINE}</p>
          </div>
          {Object.entries(NAV_LINKS).map(([name, links]) => (
            <nav key={name} aria-label={name}>
              <p className="text-sm font-extrabold">{name}</p>
              <ul className="mt-1">
                {links.map((l) => (
                  <li key={l.to}>
                    <Link to={l.to} className="flex min-h-11 items-center text-[15px] text-muted-foreground hover:text-link md:min-h-9">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <p className="mt-8 border-t border-border pt-6 text-sm text-muted-foreground">© {new Date().getFullYear()} Neesh AI</p>
      </div>
    </footer>
  );
}
