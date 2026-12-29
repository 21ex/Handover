import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const api = `http://localhost:${process.env.PORT ?? 4310}`;

export default defineConfig({
  root: "web",
  plugins: [react()],
  build: { outDir: "../dist", emptyOutDir: true },
  server: { port: 4311, host: true, proxy: { "/api": api, "/photos": api } },
  test: { root: ".", include: ["tests/**/*.test.ts"] },
} as any);
