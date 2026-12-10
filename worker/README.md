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
   - `DISCORD_BOT_TOKEN` (for the site's Discord bot)
5. Set the GitHub Pages repository variable `VITE_API_BASE` to the Worker base URL, e.g. `https://YOUR-WORKER.workers.dev`, then rerun the Pages workflow.

## Discord bot

1. In the [Discord Developer Portal](https://discord.com/developers/applications), create an application, then a bot for it. Copy the bot token.
2. Save the token as a Worker secret: `npx wrangler secret put DISCORD_BOT_TOKEN`.
3. Open **Manage → More** on the site. The panel shows an **Add the bot to your server** button built from the saved token. Use it to invite the bot with the needed permissions (view channels, send messages, embed links, read history, mention roles).
4. Paste each channel id (right-click a channel → Copy Channel ID) in the bot settings and tick which events go where.
5. Optional: `npx wrangler secret put DISCORD_PING_ROLE_ID` with the id of the role to tag. If it is missing, the bot looks the role up by name (`vrgamesping`, `vrgames`, `vr`, `updateping`).

With the token saved, the bot posts new games, game updates (a build or download change), new requests and request status changes on its own. The panel's **Test bot**, **Send** and **Auto-write & send** buttons use the same token.

If a channel id is left empty, the bot looks the channel up by name in the servers it is in (`updates`, `new-games`, `leaks`, `requests`, `approved-requests`, `refused-requests`, `deleted-requests`). A saved id always wins.

The bot needs **View Channel** and **Send Messages** in each of those channels. Channels that deny `@everyone` must also allow the bot's role, or the post fails with "Missing Permissions".

### Website update digest

Once a day (18:00 UTC, the cron in `wrangler.toml`) the bot looks at the games added or changed in the last 7 days. When 3 or more changed, it posts one summary embed to the updates channel instead of many posts, and tags the ping role. It posts again only after new changes. `digest_days` and `digest_min_changes` in `BotConfig` change the window and the minimum; the `Digest` update event turns it off.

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
- `GET /api/bot/identity` — admin-only; the saved bot's name and invite link.
- `POST /api/bot/test` — admin-only; posts a test line to the chosen channel.
- `POST /api/bot/message` — admin-only; posts a written message (optional image) to the chosen channel.
- `POST /api/bot/auto` — admin-only; builds a post from the newest games and sends it.
- `POST /api/bot/digest` — admin-only; posts the website update digest now (`{"force": false}` to respect the minimum).
- `DELETE /api/storage/file?path=...` — admin-only delete.

## Important limitations

A public GitHub repository means uploaded files are publicly accessible, including through GitHub itself. The Worker protects write operations, not public visibility. GitHub is repository-backed file storage, not a general-purpose object-storage service; keep uploads modest and avoid frequent large-file writes.

This is the authentication and file-storage foundation, not yet a complete migration of the old Base44 backend. Existing catalogue, votes, download tracking, publishers, bundles, requests, and moderation features still need their API/data migration before every original feature is live.



## Public API caching

Cloudflare Workers Cache is enabled for public entity-list API responses only. The public catalogue, updates, publishers, and other public collections are cached at the edge for up to one hour with a short stale-while-revalidate window. Writes purge the matching collection tag globally. Request query parameters are part of the cache key, so filters, sort order, and page limits remain distinct. Private account collections are never edge-cached. The Worker continues to use KV for sessions and persistent records.
