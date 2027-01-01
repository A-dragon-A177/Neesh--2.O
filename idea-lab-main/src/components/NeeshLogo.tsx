import logo from "@/assets/neesh-ai-logo.webp";
import logoOnDark from "@/assets/neesh-ai-logo-on-dark.webp";
import mark from "@/assets/neesh-ai-mark.webp";
import stacked from "@/assets/neesh-ai-logo-stacked.webp";
import { cn } from "@/lib/utils";

interface NeeshLogoProps {
  size?: "sm" | "md" | "lg";
  /** false shows the pin on its own, for small square spots. */
  showText?: boolean;
  /** White letters, for black or dark photo backgrounds. */
  onDark?: boolean;
  className?: string;
}

const HEIGHT = { sm: "h-11", md: "h-14", lg: "h-36" };
const MARK_HEIGHT = { sm: "h-8", md: "h-10", lg: "h-16" };

/** The Neesh AI logo. "lg" is the stacked version with the tagline. */
export const NeeshLogo = ({ size = "md", showText = true, onDark = false, className }: NeeshLogoProps) => {
  const [src, width, height] = !showText
    ? [mark, 210, 256]
    : size === "lg" && !onDark
      ? [stacked, 434, 420]
      : [onDark ? logoOnDark : logo, 544, 224];
  return (
    <span className={cn("flex items-center justify-center", className)}>
      <img src={src} alt="Neesh AI" width={width} height={height} className={cn("w-auto object-contain", (showText ? HEIGHT : MARK_HEIGHT)[size])} />
    </span>
  );
};
export default NeeshLogo;
