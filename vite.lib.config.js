// Builds the installable package (npm install github:joshuamettle/mettle-comments)
// into lib/. The demo site uses vite.config.js instead.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "lib",
    emptyOutDir: true,
    lib: {
      entry: "src/mettle-comments/index.js",
      formats: ["es"],
      fileName: () => "index.js",
      cssFileName: "style",
    },
    rollupOptions: {
      // Provided by the app that installs the package.
      external: [/^react($|\/)/, /^react-dom($|\/)/, /^@supabase\/supabase-js/, /^@tabler\/icons-react/],
    },
  },
});
