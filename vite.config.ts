import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { resolve } from "node:path";
import { nitro } from "nitro/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    tailwindcss(),
    tsconfigPaths(),
    tanstackStart(),
    nitro({ config: { preset: "node-server" } }),
    react(),
  ],
  resolve: {
    // Keep the @/ alias available to legacy JSX files as well as TypeScript files.
    alias: { "@": resolve(process.cwd(), "src") },
  },
  tanstackStart: {
    server: { entry: "server" },
  },
});
