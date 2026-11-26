import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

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
    plugins: [react()],
    // strictPort: if an older copy still holds 5173, fail loudly instead of
    // silently moving to 5174 while the browser keeps showing the old copy.
    server: { port: 5173, strictPort: true, proxy },
    preview: { proxy },
  };
});
