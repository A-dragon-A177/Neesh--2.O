import { useEffect } from "react";

const SITE = "https://neeshglobal.com";

interface SeoHeadProps {
  title: string;
  description: string;
  /** The page's own address without the domain, such as "/pricing". */
  path: string;
  ogType?: string;
  ogImage?: string;
  /** Keeps the page out of search results. */
  noindex?: boolean;
}

/** Cuts long text at the end of a word. */
export function shortText(text: string | null | undefined, max = 150): string {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 2).replace(/\s+\S*$/, "")}...`;
}

function setMeta(attr: "name" | "property", key: string, content: string) {
  let element = document.querySelector(`meta[${attr}="${key}"]`);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attr, key);
    document.head.appendChild(element);
  }
  element.setAttribute("content", content);
}

/** Sets the title, description, sharing text and address of a page. Pass null while its data is still loading. */
export function useSeo(props: SeoHeadProps | null) {
  const { title, description, path, ogType = "website", ogImage = `${SITE}/neesh-ai-share.png`, noindex = false } = props || ({} as SeoHeadProps);

  useEffect(() => {
    if (!title) return;
    const url = SITE + path;

    document.title = title;
    setMeta("name", "title", title);
    setMeta("name", "description", description);

    setMeta("property", "og:title", title);
    setMeta("property", "og:description", description);
    setMeta("property", "og:url", url);
    setMeta("property", "og:type", ogType);
    setMeta("property", "og:image", ogImage);

    setMeta("name", "twitter:title", title);
    setMeta("name", "twitter:description", description);
    setMeta("name", "twitter:image", ogImage);

    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      document.head.appendChild(canonical);
    }
    canonical.setAttribute("href", url);

    if (noindex) setMeta("name", "robots", "noindex, follow");
    else document.querySelector('meta[name="robots"]')?.remove();
  }, [title, description, path, ogType, ogImage, noindex]);
}

export const SeoHead = (props: SeoHeadProps) => {
  useSeo(props);
  return null;
};
