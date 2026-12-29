import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, Home } from "lucide-react";
import { RingArt } from "@/components/feed/FeedParts";
import { useSeo } from "@/components/SeoHead";
import { Button } from "@/components/ui/button";

const NotFound = () => {
  const location = useLocation();
  useSeo({
    title: "Page not found | Neesh AI",
    description: "This page does not exist or has moved.",
    path: location.pathname,
    noindex: true,
  });

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <main className="page-grid flex min-h-screen items-center justify-center bg-background p-4">
      <div className="hero-card w-full max-w-lg rounded-3xl border border-border px-6 py-12 text-center">
        <RingArt className="mb-6" />
        <h1 className="text-3xl font-extrabold tracking-tight">
          Page <span className="text-link">Not Found</span>
        </h1>
        <p className="mx-auto mt-3 max-w-sm text-base text-muted-foreground">This page does not exist or has moved.</p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Button asChild size="lg">
            <Link to="/">
              <Home aria-hidden="true" /> Go Home
            </Link>
          </Button>
          <Button variant="outline" size="lg" onClick={() => window.history.back()}>
            <ArrowLeft aria-hidden="true" /> Go back
          </Button>
        </div>
      </div>
    </main>
  );
};

export default NotFound;
