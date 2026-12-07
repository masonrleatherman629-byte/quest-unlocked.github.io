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

The current GitHub Pages edition therefore disables sign-in and server-backed management. Game listings and live database content must be exported into static data files before they can appear in the public catalogue. Do not add credentials or private API keys to client-side files.
