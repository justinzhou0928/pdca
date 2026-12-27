import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Lets E2E (or a second preview) point the dev proxy at a non-default API port.
const apiProxyTarget = process.env.PDCA_API_PROXY_TARGET ?? "http://127.0.0.1:3000";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    watch: {
      // Atomic editors (including the agent's patch tool) create temporary dirs;
      // watching them crashes the dev server on Windows with EBUSY.
      ignored: ["**/.*.tmpdir/**", "**/*.tmpdir/**"],
    },
    proxy: {
      "/api": {
        target: apiProxyTarget,
        changeOrigin: true,
      },
    },
  },
});
