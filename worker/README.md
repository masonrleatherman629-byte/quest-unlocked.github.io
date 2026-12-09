# Quest Unlocked API (Cloudflare Worker)

GitHub Pages hosts the frontend. This Worker handles Google sign-in and secure writes to a separate GitHub repository used as public file storage.

## Public file storage

1. Create a **public** GitHub repository named `quest-unlocked-storage` under `masonrleatherman629-byte` (or change `GH_STORAGE_REPO` in `wrangler.toml`).
2. Files uploaded here are public and can be downloaded by anyone. Only signed-in administrators can upload, edit, or delete through this API.
3. Create a fine-grained GitHub token restricted to that storage repository with **Contents: Read and write** and **Metadata: Read-only**. Keep it only as a Worker secret.

## Google sign-in

1. In Google Cloud Console, create an OAuth client ID of type **Web application**.
2. Add the Worker callback URL to **Authorized redirect URIs**:
   `https://YOUR-WORKER.workers.dev/api/auth/callback`
3. Add the deployed site origin to **Authorized JavaScript origins** only if Google requests it; the OAuth redirect flow itself uses the callback URL.
4. Set the administrator email as a Worker secret (not in the public repository): run `npx wrangler secret put ADMIN_EMAILS` and enter the exact Google account email. Additional admin emails can be comma-separated.

## Cloudflare setup

1. Create a KV namespace named `quest-unlocked-sessions`; put its namespace ID in `wrangler.toml` instead of `REPLACE_WITH_KV_NAMESPACE_ID`.
2. Set `SITE_URL`, `GH_STORAGE_REPO`, and `ALLOWED_ORIGINS` in `wrangler.toml` to your actual deployment values.
3. From this folder, deploy with `npx wrangler deploy`.
4. Add these Worker secrets (never put them in frontend code):
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `GOOGLE_CALLBACK_URL` (exact callback URL above)
   - `GH_STORAGE_TOKEN`
5. Set the GitHub Pages repository variable `VITE_API_BASE` to the Worker base URL, e.g. `https://YOUR-WORKER.workers.dev`, then rerun the Pages workflow.

## API routes

- `GET /api/health` — health check.
- `GET /api/auth/login` — begin Google OAuth.
- `GET /api/auth/callback` — verify Google identity and create an HttpOnly session.
- `GET /api/auth/me` — current session.
- `POST /api/auth/logout` — end session.
- `POST /api/uploads` — admin-only upload (20 MB maximum) to the public storage repository.
- `GET /api/files/uploads/...` — public download endpoint; no sign-in required.
- `GET /api/storage/files?path=uploads` — admin-only directory listing.
- `PUT /api/storage/file` — admin-only text-file create/update.
- `DELETE /api/storage/file?path=...` — admin-only delete.

## Database storage

Application entities (games, publishers, bundles, updates, comments, votes, requests, profiles, and related records) are stored in the existing Cloudflare D1 database `quest-unlocked-db`. The Worker binds it as `SITE_DB`.

Workers KV is reserved for short-lived OAuth state and login sessions (`SESSIONS`). A one-time step in the Worker deployment workflow copies the existing `entity:` records from KV into D1 before the new Worker is deployed. The old KV records are deliberately retained as a non-destructive backup.

Do not restore application entities into KV. Use D1 for persistent site records.

## Important limitations

A public GitHub repository means uploaded files are publicly accessible, including through GitHub itself. The Worker protects write operations, not public visibility. GitHub is repository-backed file storage, not a general-purpose object-storage service; keep uploads modest and avoid frequent large-file writes.

This is the authentication and file-storage foundation, not yet a complete migration of the old Base44 backend. Existing catalogue, votes, download tracking, publishers, bundles, requests, and moderation features still need their API/data migration before every original feature is live.
