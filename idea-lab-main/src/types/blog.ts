export interface PublicBlogExcerpt {
  id: string;
  slug: string;
  domain: string;
  question: string;
  response: string;
  founderRating: number;
  explorerDisplayName: string;
  createdAt: string;
  domainSlug?: string;
  explorerUsername?: string | null;
}
