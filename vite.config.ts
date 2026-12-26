import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  // Self-hosted VPS target: emit a standalone Node.js server via Nitro.
  nitro: { preset: "node-server" },
  tanstackStart: {
    server: { entry: "server" },
  },
});
