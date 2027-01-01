import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import fs from "fs";
import { homeHtml } from "./src/content/homeHtml";

/** Big website-only files. They would add over 100 MB to the phone app. */
const WEBSITE_ONLY = ["videos", "images", "avatars", "bg-frames", "sw.js", "offline.html", "manifest.webmanifest", "og-default.png", "opengraph.jpg", "neesh-brand-logo.jpg", "neesh-logo.png", "neesh-ai-share.png", "neesh-ai-maskable-icon.png", "favicon.ico", "favicon.png"];

/** Build for the Android and iPhone apps: `npm run build:app`. */
function phoneApp(): Plugin {
  return {
    name: "neesh-phone-app",
    // The apps sell nothing, so they do not load the payment script.
    transformIndexHtml: (html) => html.replace(/\s*<script src="https:\/\/sdk\.cashfree\.com[^>]*><\/script>/, "").replace(/\s*<link rel="manifest"[^>]*>/, ""),
    writeBundle: ({ dir }) => {
      if (!dir) return;
      for (const name of fs.readdirSync(dir)) {
        if (!WEBSITE_ONLY.includes(name) && !name.endsWith(".gif")) continue;
        const file = path.join(dir, name);
        // rmSync skips files with special letters in the name on Windows.
        if (fs.statSync(file).isDirectory()) fs.rmSync(file, { recursive: true });
        else fs.unlinkSync(file);
      }
    },
  };
}

/**
 * The website gets two HTML files:
 * - index.html is the home page, with its words inside, so tools that do not run code can read it.
 * - app.html is the empty page for every other address (see vercel.json). It must not claim to be the home page.
 */
function websiteHtml(): Plugin {
  return {
    name: "neesh-website-html",
    apply: "build",
    writeBundle: ({ dir }, bundle) => {
      if (!dir) return;
      const file = path.join(dir, "index.html");
      const html = fs.readFileSync(file, "utf8");
      const root = '<div id="root"></div>';
      if (!html.includes(root)) throw new Error(`index.html needs ${root} for the home page text.`);
      const shell = html
        .replace(/\s*<link rel="canonical"[^>]*>/, "")
        .replace(/\s*<meta property="og:url"[^>]*>/, "")
        .replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "");
      fs.writeFileSync(path.join(dir, "app.html"), shell);
      // The function form keeps "$1" prices in the text from being read as a pattern.
      // The home page asks for its 3D code right away, together with the app.
      const story = Object.values(bundle).find((f) => f.type === "chunk" && f.name === "story");
      if (story?.type !== "chunk") throw new Error("The 3D code (landing3d/story.js) is missing from the build.");
      const early = [story.fileName, ...story.imports.filter((f) => f.includes("vendor-three"))].map((f) => `<link rel="modulepreload" crossorigin href="/${f}">`).join("");
      fs.writeFileSync(file, html.replace("</head>", () => `${early}</head>`).replace(root, () => `<div id="root">${homeHtml()}</div>`));
    },
  };
}

/** The app cannot reach this computer from someone else's phone, so a real server address is needed. */
function checkServer(mode: string) {
  const { VITE_BACKEND_URL = "" } = loadEnv(mode, __dirname, "VITE_");
  if (VITE_BACKEND_URL.startsWith("https://") || process.env.APP_TEST_BUILD) return;
  throw new Error("Set VITE_BACKEND_URL to your live https:// server in .env.app, or use npm run build:app:test for a test build.");
}

// https://vitejs.dev/config/
export default defineConfig(({ mode, command }) => {
  const app = mode.startsWith("app");
  if (app && command === "build") {
    checkServer(mode);
    // Phone notifications work once Firebase's file is in place. Without it Android would close the app.
    process.env.VITE_PUSH_ENABLED = String(fs.existsSync(path.join(__dirname, "android/app/google-services.json")));
  }
  return {
  server: {
    host: "::",
    port: 7000,
    proxy: {
      "/api": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
    },
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), app ? phoneApp() : websiteHtml()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    outDir: app ? "dist-app" : "dist",
    rollupOptions: {
      output: {
        manualChunks: {
          // Split heavy vendor libraries into separate, cacheable chunks.
          // This prevents a single 800 KB+ monolith that blocks page render.
          'vendor-three': ['three'],
          'vendor-animation': ['gsap', 'gsap/ScrollTrigger', 'framer-motion', 'lenis'],
          'vendor-charts': ['recharts'],
          'vendor-supabase': ['@supabase/supabase-js'],
          'vendor-ui': [
            '@radix-ui/react-dialog',
            '@radix-ui/react-dropdown-menu',
            '@radix-ui/react-select',
            '@radix-ui/react-popover',
            '@radix-ui/react-tabs',
            '@radix-ui/react-tooltip',
            '@radix-ui/react-accordion',
          ],
        },
      },
    },
  },
  };
});
