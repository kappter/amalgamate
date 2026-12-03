import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vite";

/**
 * Defaults to "/amalgamate/" for GitHub Pages deployment at
 * https://kappter.github.io/amalgamate/.
 * Override with VITE_BASE_PATH="/" when hosting at a root domain.
 */
const basePath = process.env.VITE_BASE_PATH ?? "/amalgamate/";

export default defineConfig({
  base: basePath,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
