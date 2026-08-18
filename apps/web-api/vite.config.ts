import {resolve} from "node:path";
import {defineConfig} from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@shadow-moc/contracts": resolve(import.meta.dirname, "../../packages/contracts/src/index.ts")
    }
  },
  server: {proxy: {"/api": "http://localhost:3000", "/healthz": "http://localhost:3000", "/readyz": "http://localhost:3000"}},
  build: {outDir: "dist", emptyOutDir: true}
});
