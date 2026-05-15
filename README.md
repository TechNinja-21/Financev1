# Clinical Invoice Hub

A Vite + React + TanStack Start application for local invoice, payment, user, and CRA data management.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start development server:
   ```bash
   npm run dev
   ```

3. Build for production:
   ```bash
   npm run build
   ```

4. Preview production build locally:
   ```bash
   npm run preview
   ```

## Cloudflare Pages Deployment

This repository builds a client bundle and a Cloudflare Worker target using `@cloudflare/vite-plugin` and `@tanstack/react-start`.

- Build command: `npm run build`
- Output directory: `dist/tanstack_start_app`
- Wrangler config: `wrangler.jsonc`

### Cloudflare Pages settings

This project produces a static client bundle and a separate SSR Worker build. Cloudflare Pages should be configured to deploy the static output only; the plugin will generate the Worker config into the `dist` output for a separate Worker deployment.

Use these settings in the Pages UI:
- Framework preset: `None` or `Other`
- Build command: `npm run build`
- Build output directory: `dist/tanstack_start_app`

Do not add a `pages_build_output_dir` entry to `wrangler.jsonc` in the repo — Pages will validate the root Wrangler config and Reject files that contain both `main` (Worker) and `pages_build_output_dir`. If you want Pages to serve the static bundle and the Worker together, set the Pages Build Output Directory above and allow the plugin to write the redirect worker config under `dist/` during the build.

## Notes

- `wrangler.jsonc` is configured to point Pages at the generated worker output.
- The app uses local browser storage / IndexedDB for user/session data.
- Reset functionality is provided in the login flow to clear local data if needed.
