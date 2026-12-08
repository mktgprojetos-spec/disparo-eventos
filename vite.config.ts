import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

export default defineConfig(({ mode }) => ({
  base: process.env.GITHUB_PAGES === "true" ? "/disparo-eventos/" : "/",
  server: { host: "::", port: 8080 },
  preview: { host: "::", allowedHosts: [".us5.manus.computer"] },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  build: {
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks: {
          xlsx: ["xlsx"],
          pdf: ["jspdf", "jspdf-autotable"],
          charts: ["recharts"],
        },
      },
    },
  },
}));
