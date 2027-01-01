import { toast } from "sonner";
import { Share } from "@capacitor/share";
import { isStoreApp } from "./platform";

/** Opens the phone's share menu, or copies the link on a computer. True when the link was copied. */
export async function shareLink(url: string, title?: string): Promise<boolean> {
  try {
    if (isStoreApp()) {
      await Share.share({ title, url });
      return false;
    }
    if (navigator.share && window.matchMedia?.("(pointer: coarse)").matches) {
      await navigator.share({ title, url });
      return false;
    }
  } catch {
    // The person closed the share menu.
    return false;
  }
  try {
    await navigator.clipboard.writeText(url);
    toast.success("Link copied");
    return true;
  } catch {
    toast.error("Could not copy the link.");
    return false;
  }
}
