# Quest Unlocked — GitHub Pages edition

This repository is being adapted to run as a static client-side site on GitHub Pages.

## Hosting

The site is built by GitHub Actions from the `main` branch. TanStack Start runs in SPA mode and the workflow publishes `dist/client`. The generated SPA shell is copied to `index.html` and `404.html` so GitHub Pages can serve the app at the project URL and hand unknown paths to the client router.

## Local development

```bash
npm install --legacy-peer-deps
npm run dev
npm run build
```

## Static-hosting limitations

GitHub Pages serves static files only. It does not run server functions, API routes, authentication services, database operations, private secrets, or file-upload endpoints.

The frontend is hosted on GitHub Pages. A companion Cloudflare Worker in `worker/` provides GitHub OAuth sessions and a private GitHub storage repository for uploaded files. Set the GitHub Actions repository variable `VITE_API_BASE` to the deployed Worker URL before rebuilding the Pages site.

The Worker is a backend foundation; the existing Base44 server-function layer and all data models still need migration before the complete catalogue, admin tools, voting, requests, and other backend features are restored. See `worker/README.md` for setup. Never place the GitHub storage token in frontend code.
