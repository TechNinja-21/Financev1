import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { cloudflare } from "@cloudflare/vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";

export default defineConfig({
  plugins: [
    tanstackStart({
      start: { entry: "start" },
      server: { entry: "server" },
    }),
    react(),
    tsconfigPaths(),
    tailwind(),
    cloudflare({
      config: (config) => ({
        triggers: { crons: [] },
      }),
    }),
  ],
});
