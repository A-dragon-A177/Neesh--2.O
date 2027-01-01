// Any address the app does not know. The visitor still sees the app's own "Page Not Found" screen.
import { appPage, firstText } from "./_lib/site.js";

export const config = { runtime: "edge" };

export default function handler(request) {
  return appPage(new URL(request.url).origin, {
    status: 404,
    noindex: true,
    title: "Page not found | Neesh AI",
    description: "This page does not exist or has moved.",
    body: firstText("<h1>Page not found</h1><p>This page does not exist or has moved.</p>"),
  });
}
