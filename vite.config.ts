import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// The public REST API sends no CORS headers, so the browser reaches it through
// the dev (and preview) server: /lcd/* is forwarded to QORE_REST_PROXY_TARGET.
// In production, serve the app behind a proxy that does the same, or set
// VITE_QORE_REST_URL to an endpoint that allows your origin.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  // Defaults to the public testnet, so a fresh clone works without a .env file.
  const target = env.QORE_REST_PROXY_TARGET || "https://api-testnet.qore.host";
  const proxy = {
    "/lcd": { target, changeOrigin: true, rewrite: (p: string) => p.replace(/^\/lcd/, "") },
  };
  return {
    plugins: [
      react(),
      // Makes the game installable and playable offline. The service worker keeps the app itself (page, scripts,
      // styles, fonts, icons); it never touches /lcd, so the leaderboard and proofs always come from the chain.
      // A new deploy replaces the old copy on the next visit (autoUpdate), so players are not stuck on a stale build.
      VitePWA({
        registerType: "autoUpdate",
        includeAssets: ["icons/apple-touch-icon.png"],
        manifest: {
          name: "Quantum Siege",
          short_name: "Quantum Siege",
          description:
            "A survival game about the day quantum computers break classical shields. Seal your score on QoreChain.",
          start_url: "/",
          scope: "/",
          display: "standalone",
          orientation: "any",
          background_color: "#050914",
          theme_color: "#050914",
          icons: [
            { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
            { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        },
        workbox: {
          globPatterns: ["**/*.{js,css,html,png,svg,woff,woff2,webmanifest}"],
          // Anything over 1 MB is left out of the offline copy: that is the QoreChain library (about 3 MB), which is
          // only needed to upload a score, and uploading needs a connection anyway. It is fetched when an upload starts.
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          manifestTransforms: [
            (entries) => ({ manifest: entries.filter((entry) => entry.size <= 1024 * 1024), warnings: [] }),
          ],
          navigateFallback: "index.html",
          navigateFallbackDenylist: [/^\/lcd/],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
        },
      }),
    ],
    // strictPort: if an older copy still holds 5173, fail loudly instead of
    // silently moving to 5174 while the browser keeps showing the old copy.
    server: { port: 5173, strictPort: true, proxy },
    preview: { proxy },
  };
});
