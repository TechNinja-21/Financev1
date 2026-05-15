import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import cloudflare from "@cloudflare/vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";

export default defineConfig({
  plugins: [
    react(),
    tsconfigPaths(),
    tailwind(),
    tanstackStart({
      start: { entry: "server" },
    }),
    cloudflare(),
  ],
});
