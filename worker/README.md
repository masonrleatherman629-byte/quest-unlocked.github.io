# Quest Unlocked API (Cloudflare Worker)

This Worker is the secure API companion for the GitHub Pages frontend. GitHub Pages remains the static website host; this Worker handles GitHub OAuth sessions and private GitHub Storage repository operations.

## Required setup

1. Create a **private** GitHub repository named `quest-unlocked-storage` under the same GitHub account.
2. Create a fine-grained GitHub token restricted to that storage repository with **Contents: Read and write** and **Metadata: Read-only**. Do not put this token in website code or GitHub Pages files.
3. Create a GitHub OAuth App. Set its callback URL to `https://YOUR-WORKER.workers.dev/api/auth/callback`. Use the Worker hostname after deployment.
4. Create a Cloudflare KV namespace named `quest-unlocked-sessions`; copy its namespace ID into `wrangler.toml`.
5. In this directory, install Wrangler and deploy:
   `npx wrangler deploy`
6. Add Worker secrets:
   - `GITHUB_CLIENT_ID`
   - `GITHUB_CLIENT_SECRET`
   - `GH_STORAGE_TOKEN`
   - `GITHUB_CALLBACK_URL` (the exact OAuth callback URL)
7. Change `SITE_URL`, `GH_STORAGE_REPO`, `ADMIN_GITHUB_USERS`, and `ALLOWED_ORIGINS` in `wrangler.toml` to the real values, then redeploy.

## API

- `GET /api/health` — health check.
- `GET /api/auth/login` — begin GitHub OAuth.
- `GET /api/auth/callback` — OAuth callback; creates a secure HttpOnly session cookie.
- `GET /api/auth/me` — current session.
- `POST /api/auth/logout` — end session.
- `POST /api/uploads` — admin-only multipart upload (20 MB maximum) to the private storage repository.
- `GET /api/storage/files?path=uploads` — admin-only directory listing.
- `PUT /api/storage/file` — admin-only text-file create/update.
- `DELETE /api/storage/file?path=...` — admin-only delete.

## Important

This API is the secure storage/authentication foundation, not a complete port of all Base44 data operations yet. The existing app's server functions, game catalogue, votes, downloads, publishers, bundles, requests, and moderation flows still need to be migrated to Worker endpoints and imported into GitHub Storage before every old feature is live. The GitHub OAuth app signs users in with GitHub; admin access is granted only to usernames in `ADMIN_GITHUB_USERS`. Never expose the storage token in frontend environment variables.
