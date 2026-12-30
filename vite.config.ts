import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { resolve } from "node:path";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tailwindcss(), tsconfigPaths(), tanstackStart(), react()],
  resolve: {
    // Keep the @/ alias available to legacy JSX files as well as TypeScript files.
    alias: { "@": resolve(process.cwd(), "src") },
  },
  // Self-hosted VPS target: emit a standalone Node.js server via Nitro.
  nitro: { preset: "node-server" },
  tanstackStart: {
    server: { entry: "server" },
  },
});
