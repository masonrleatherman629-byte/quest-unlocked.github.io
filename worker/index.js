const API_VERSION = "2022-11-28";
const SESSION_TTL = 60 * 60 * 24 * 14;
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

function cors(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((v) => v.trim()).filter(Boolean);
  const headers = { "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS", "access-control-allow-headers": "Content-Type", "access-control-allow-credentials": "true", "vary": "Origin" };
  if (allowed.includes(origin)) headers["access-control-allow-origin"] = origin;
  return headers;
}

function cookie(request, name) {
  const value = request.headers.get("Cookie") || "";
  const match = value.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]*)"));
  return match ? decodeURIComponent(match[1]) : "";
}
function setCookie(name, value, maxAge) {
  return name + "=" + encodeURIComponent(value) + "; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=" + maxAge;
}
function clearCookie(name) {
  return name + "=; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=0";
}


// Quest Store and version-page import helpers. All remote page reads happen in the Worker.
const QSDB_ORIGIN = "https://queststoredb.com";
const IMPORT_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
let qsdbCache = { at: 0, slugs: null };
const normalizeGameTitle = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
async function qsdbSlugs() {
  if (qsdbCache.slugs && Date.now() - qsdbCache.at < 600000) return qsdbCache.slugs;
  const response = await fetch(QSDB_ORIGIN + "/sitemap.xml", { headers: { "user-agent": IMPORT_UA } });
  if (!response.ok) throw new Error("Quest Store catalogue is unavailable.");
  const xml = await response.text();
  const map = new Map();
  for (const match of xml.matchAll(/<loc>https:\/\/queststoredb\.com\/(?:game|app)\/([^<]+)<\/loc>/g)) {
    const slug = match[1].replace(/\/$/, "");
    map.set(normalizeGameTitle(slug.replace(/-\d+$/, "")), slug);
  }
  qsdbCache = { at: Date.now(), slugs: map };
  return map;
}
function findQsdbSlug(slugs, title) {
  const key = normalizeGameTitle(title);
  if (key.length < 3) return null;
  if (slugs.has(key)) return slugs.get(key);
  if (key.length < 6) return null;
  let best = null;
  for (const [candidate, slug] of slugs) {
    if ((candidate.startsWith(key) || key.startsWith(candidate)) && (!best || candidate.length > best.length)) best = { candidate, slug };
  }
  return best?.slug || null;
}
async function qsdbPage(slug) {
  const response = await fetch(QSDB_ORIGIN + "/game/" + encodeURIComponent(slug) + "/", { headers: { "user-agent": IMPORT_UA } });
  if (!response.ok) return null;
  const html = await response.text();
  const raw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i)?.[1];
  if (!raw) return null;
  try {
    const payload = JSON.parse(raw);
    const listing = payload["@graph"]?.[0] || payload;
    return listing?.name ? { listing, html } : null;
  } catch { return null; }
}
function qsdbImage(url, origin) {
  if (!url || !/^https:\/\//i.test(url)) return "";
  return (origin || "") + "/api/store-image?url=" + encodeURIComponent(url);
}
async function qsdbDetails(slug, origin) {
  const page = await qsdbPage(slug);
  if (!page) return null;
  const { listing, html } = page;
  const offers = Array.isArray(listing.offers) ? listing.offers : listing.offers ? [listing.offers] : [];
  const modes = (Array.isArray(listing.playMode) ? listing.playMode : [listing.playMode]).filter(Boolean).map(String);
  const single = modes.some((mode) => /SinglePlayer/i.test(mode));
  const multi = modes.some((mode) => /MultiPlayer/i.test(mode));
  const images = (Array.isArray(listing.image) ? listing.image : [listing.image]).filter((v) => typeof v === "string" && v);
  const shots = new Map();
  for (const match of html.matchAll(/\/media\/([^"'\s]*?_screenshots_(\d+)\.(?:webp|jpg|jpeg|png))/gi)) {
    const index = Number(match[2]), small = match[1].includes("_small_screenshots_");
    if (!shots.has(index) || (shots.get(index).small && !small)) shots.set(index, { url: QSDB_ORIGIN + "/media/" + match[1], small });
  }
  const videoPatterns = [
    /<video[^>]*data-carousel-video[^>]*\ssrc="([^"]+)"/i,
    /<video(?![^>]*\bautoplay\b)[^>]*\ssrc="([^"]+\.mp4[^"]*)"/i,
    /<meta[^>]+property="og:video(?::url)?"[^>]+content="([^"]+)"/i,
    /<video[^>]*\ssrc="([^"]+\.mp4[^"]*)"/i
  ];
  let trailer = "";
  for (const pattern of videoPatterns) { const found = html.match(pattern)?.[1]; if (found) { trailer = found.replace(/&amp;/g, "&"); break; } }
  const genres = (Array.isArray(listing.genre) ? listing.genre : [listing.genre]).filter((v) => typeof v === "string" && v).slice(0, 8);
  const offersInStock = offers.some((offer) => String(offer.availability || "").endsWith("InStock"));
  return {
    source: "Quest Store DB", title: listing.name,
    developer: listing.creator?.name || listing.author?.name || listing.publisher?.name || "",
    description: typeof listing.description === "string" ? listing.description.trim() : "",
    release_date: typeof listing.datePublished === "string" ? listing.datePublished.slice(0, 10) : "",
    genres, store_status: offersInStock ? "Published" : offers.length ? "Coming soon" : "Not on store",
    store_url: offers[0]?.url || "", rating: typeof listing.aggregateRating?.ratingValue === "number" ? listing.aggregateRating.ratingValue : null,
    rating_count: typeof listing.aggregateRating?.ratingCount === "number" ? listing.aggregateRating.ratingCount : null,
    players: single && multi ? "Both" : multi ? "Multiplayer" : single ? "Single player" : "",
    image_url: qsdbImage(images[0] || "", origin),
    screenshots: [...shots.entries()].sort((a,b) => a[0]-b[0]).map(([,v]) => qsdbImage(v.url, origin)).slice(0, 8).length
      ? [...shots.entries()].sort((a,b) => a[0]-b[0]).map(([,v]) => qsdbImage(v.url, origin)).slice(0, 8)
      : images.slice(1, 7).map((image) => qsdbImage(image, origin)),
    video_urls: trailer ? [trailer] : []
  };
}
function safeImportUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error("Enter a valid webpage link."); }
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) {
    throw new Error("Only secure HTTPS links on the standard web port can be imported.");
  }
  const host = url.hostname.toLowerCase().replace(/\\.$/, "");
  const blockedName = host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
    host.endsWith(".internal") || host.endsWith(".test") || host === "metadata.google.internal" ||
    host === "metadata" || host === "instance-data";
  const ipv4 = host.match(/^(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})$/);
  const privateIp = ipv4 && (() => {
    const [a,b,c,d] = ipv4.slice(1).map(Number);
    if ([a,b,c,d].some((n) => n > 255)) return true;
    return a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 0 || b === 168)) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 255 && b === 255 && c === 255 && d === 255);
  })();
  if (blockedName || privateIp || host.startsWith("[") || !host.includes(".")) {
    throw new Error("That webpage address is not allowed.");
  }
  return url;
}
async function fetchImportHtml(initialUrl) {
  let target = safeImportUrl(initialUrl);
  for (let redirects = 0; redirects <= 5; redirects++) {
    const response = await fetch(target.toString(), {
      headers: { "user-agent": IMPORT_UA, accept: "text/html,application/xhtml+xml" },
      redirect: "manual",
      signal: AbortSignal.timeout(12000),
    });
    if ([301,302,303,307,308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location || redirects === 5) throw new Error("The webpage redirected too many times.");
      target = safeImportUrl(new URL(location, target).toString());
      continue;
    }
    if (!response.ok) throw new Error("That page could not be read. Check the link and try again.");
    const type = (response.headers.get("content-type") || "").toLowerCase();
    if (type && !type.includes("text/html") && !type.includes("application/xhtml+xml")) {
      throw new Error("That link did not return a webpage.");
    }
    const length = Number(response.headers.get("content-length") || 0);
    if (length > 2000000) throw new Error("That webpage is too large to import.");
    if (!response.body) return "";
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let html = "", total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 2000000) {
        await reader.cancel();
        throw new Error("That webpage is too large to import.");
      }
      html += decoder.decode(value, { stream: true });
    }
    return html + decoder.decode();
  }
  throw new Error("The webpage could not be reached safely.");
}
function parseVersionTable(html) {
  const strip = (value) => value.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/\s+/g, " ").trim();
  const isoDate = (value) => {
    if (!value) return "";
    if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0,10);
    const time = Date.parse(value);
    return Number.isNaN(time) ? value : new Date(time).toISOString().slice(0,10);
  };
  const tables = [...html.matchAll(/<table[\s\S]*?<\/table>/gi)].map((m) => m[0]);
  const table = tables.find((v) => /version\s*name/i.test(v)) || tables.find((v) => /version/i.test(v));
  if (!table) return [];
  const rows = [...table.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((m) => [...m[0].matchAll(/<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)].map((c) => strip(c[1])));
  const [header, ...body] = rows;
  if (!header) return [];
  const col = (pattern, fallback) => { const i = header.findIndex((v) => pattern.test(v.toLowerCase())); return i < 0 ? fallback : i; };
  const nameAt = col(/version\s*name|^version$/,0), codeAt = col(/code/,1), sizeAt = col(/size/,2), dateAt = col(/date/,3), statusAt = col(/status/,4);
  return body.map((cells) => {
    const state = cells[statusAt] || "";
    return { version_name: (cells[nameAt] || "").trim(), version_code: (cells[codeAt] || "").trim(), size_label: (cells[sizeAt] || "").trim(), release_date: isoDate(cells[dateAt] || ""), status: /archive/i.test(state) ? "In Archive" : /release|latest|current|live/i.test(state) ? "Released" : "Outdated", source: "Store" };
  }).filter((row) => row.version_name).slice(0,200);
}

function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function parseCsvRow(line) {
  const values = [];
  let value = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && quoted && line[i + 1] === '"') { value += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) { values.push(value); value = ""; }
    else value += ch;
  }
  values.push(value);
  return values;
}
async function legacyProfile(email) {
  const csvUrl = "https://raw.githubusercontent.com/masonrleatherman629-byte/quest-unlocked-original-source-files/main/WebMirror-users.csv";
  try {
    const response = await fetch(csvUrl, { cf: { cacheTtl: 300, cacheEverything: true } });
    if (!response.ok) return null;
    const lines = (await response.text()).replace(/^\uFEFF/, "").trim().split(/\r?\n/);
    if (lines.length < 2) return null;
    const headers = parseCsvRow(lines[0]);
    const row = lines.slice(1).map(parseCsvRow).find((values) =>
      (values[headers.indexOf("email")] || "").trim().toLowerCase() === email.toLowerCase()
    );
    if (!row) return null;
    return Object.fromEntries(headers.map((key, index) => [key, row[index] || ""]));
  } catch {
    return null;
  }
}

function safePath(value) {
  const path = (value || "").replace(/^\/+/, "");
  if (!path || path.split("/").some((part) => !part || part === "." || part === "..") || path.includes("\\")) return null;
  return path;
}
function safeName(value) {
  return (value || "upload").normalize("NFKC").replace(/[^a-zA-Z0-9._-]/g, "-").replace(/-+/g, "-").slice(-120) || "upload";
}
async function github(path, env, options = {}) {
  const response = await fetch("https://api.github.com" + path, {
    ...options,
    headers: {
      accept: "application/vnd.github+json",
      authorization: "Bearer " + env.GH_STORAGE_TOKEN,
      "x-github-api-version": API_VERSION,
      "user-agent": "Quest-Unlocked-Storage",
      ...(options.headers || {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || "GitHub API request failed (" + response.status + ")");
  return body;
}
async function currentUser(request, env) {
  const id = cookie(request, "qu_session");
  if (!id) return null;
  const raw = await env.SESSIONS.get("session:" + id);
  if (!raw) return null;
  const user = JSON.parse(raw);
  if (user.status && user.status.toLowerCase() !== "active") return null;
  return user;
}
async function requireUser(request, env, admin = false) {
  const user = await currentUser(request, env);
  if (!user) return { error: json({ error: "Sign in with Google to continue." }, 401) };
  if (admin && !user.admin) return { error: json({ error: "Administrator permission required." }, 403) };
  return { user };
}

const ENTITY_NAMES = new Set(["Game","Bundle","Publisher","Update","Favorite","Comment","Download","GameRequest","GameVote","GuideSection","LauncherBuild","SiteConfig","StaffMessage","TeamMember","VrMod","Benchmark","BotConfig","User"]);
const ADMIN_WRITE = new Set(["Game","Bundle","Publisher","Update","GuideSection","LauncherBuild","SiteConfig","StaffMessage","TeamMember","BotConfig"]);
const PUBLIC_READ = new Set(["Game","Bundle","Publisher","Update","Download","GameVote","Comment","GuideSection","LauncherBuild","SiteConfig","TeamMember","VrMod","Benchmark"]);
const OWNER_READ = new Set(["Favorite","GameRequest"]);
const USER_WRITE = new Set(["Favorite","Comment","GameVote","Benchmark","GameRequest","VrMod"]);
const OWNER_EDIT = new Set(["Favorite","Comment","GameVote","Benchmark","GameRequest","VrMod"]);
const ENTITY_PREFIX = "entity:";
const ENTITY_INDEX_PREFIX = "entity-index:";
const LEGACY_ENTITY_EXPORT_URL = "https://raw.githubusercontent.com/masonrleatherman629-byte/quest-unlocked-original-source-files/main/quest-unlocked-database-export.json";
let legacyEntityExportCache = null;

function entityKey(name, id) { return ENTITY_PREFIX + name + ":" + id; }
function entityIndexKey(name) { return ENTITY_INDEX_PREFIX + name; }
function nextUtcEntityIndexRefresh(now = Date.now()) {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1, 0, 15, 0);
}

async function readEntity(env, name, id) {
  const raw = await env.SESSIONS.get(entityKey(name, id));
  return raw ? JSON.parse(raw) : null;
}

async function loadLegacyEntityExport() {
  if (legacyEntityExportCache && Date.now() - legacyEntityExportCache.loadedAt < 60000) {
    return legacyEntityExportCache.data;
  }
  const response = await fetch(LEGACY_ENTITY_EXPORT_URL, {
    headers: { "user-agent": "Quest-Unlocked-Entity-Index-Fallback" },
  });
  if (!response.ok) throw new Error("The temporary catalogue backup could not be loaded.");
  const data = await response.json();
  if (data.app !== "Quest Unlocked" || !data.records || typeof data.records !== "object") {
    throw new Error("The temporary catalogue backup failed its integrity check.");
  }
  legacyEntityExportCache = { loadedAt: Date.now(), data };
  return data;
}

// Index writes happen only after a list index exists. This avoids an extra KV
// read/write for every normal create or delete before a collection is indexed.
async function updateEntityIndex(env, name, { add = [], remove = [] } = {}) {
  try {
    const key = entityIndexKey(name);
    const raw = await env.SESSIONS.get(key);
    if (!raw) return;
    const stored = JSON.parse(raw);
    const currentIds = Array.isArray(stored) ? stored : stored?.ids;
    if (!Array.isArray(currentIds)) return;
    const ids = new Set(currentIds.map(String));
    for (const id of add) ids.add(String(id));
    for (const id of remove) ids.delete(String(id));
    const manifest = Array.isArray(stored)
      ? { ids: [...ids], source: "legacy-index", refreshed_at: new Date().toISOString(), refresh_after: nextUtcEntityIndexRefresh() }
      : { ...stored, ids: [...ids] };
    await env.SESSIONS.put(key, JSON.stringify(manifest));
  } catch (error) {
    console.error("Entity ID index update failed for", name, error?.message || error);
  }
}

async function listEntities(env, name) {
  let ids = null;
  let backupRows = null;
  let source = "kv";
  const indexKey = entityIndexKey(name);
  const indexRaw = await env.SESSIONS.get(indexKey);
  let manifest = null;

  if (indexRaw) {
    try {
      const stored = JSON.parse(indexRaw);
      if (Array.isArray(stored) && stored.every((id) => typeof id === "string")) {
        ids = stored;
        manifest = {
          ids,
          source: "legacy-index",
          refresh_after: 0,
        };
      } else if (stored && Array.isArray(stored.ids) && stored.ids.every((id) => typeof id === "string")) {
        ids = stored.ids;
        manifest = stored;
      }
    } catch {
      // An unreadable index is rebuilt from KV below.
    }
  }

  const refreshDue = !ids || !manifest?.refresh_after || Date.now() >= manifest.refresh_after;
  if (refreshDue) {
    const keys = [];
    let cursor;
    try {
      do {
        const page = await env.SESSIONS.list({ prefix: ENTITY_PREFIX + name + ":", cursor, limit: 1000 });
        keys.push(...page.keys.map((item) => item.name));
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor);
      const prefix = ENTITY_PREFIX + name + ":";
      ids = keys.map((key) => key.slice(prefix.length)).filter(Boolean);
      source = "kv";
      manifest = {
        ids,
        source,
        refreshed_at: new Date().toISOString(),
        refresh_after: nextUtcEntityIndexRefresh(),
      };
    } catch (error) {
      if (!/KV list\(\) limit exceeded for the day/i.test(error?.message || "")) {
        if (!ids) throw error;
        console.warn("KV entity index refresh deferred for", name, error?.message || error);
      }

      if (!ids) {
        const backup = await loadLegacyEntityExport();
        const records = backup.records[name];
        if (!Array.isArray(records)) throw error;
        backupRows = records.filter((row) => row && row.id !== undefined && row.id !== null)
          .map((row) => ({ ...row, id: String(row.id) }));
        ids = backupRows.map((row) => row.id);
        source = "export-fallback";
        console.warn("KV list quota reached; bootstrapping", name, "from the last verified export.");
      } else {
        source = manifest?.source || "legacy-index";
        if (/KV list\(\) limit exceeded for the day/i.test(error?.message || "")) {
          const backup = await loadLegacyEntityExport();
          const records = backup.records[name];
          if (Array.isArray(records)) {
            backupRows = records.filter((row) => row && row.id !== undefined && row.id !== null)
              .map((row) => ({ ...row, id: String(row.id) }));
          }
        }
      }
      manifest = {
        ids,
        source,
        refreshed_at: manifest?.refreshed_at || new Date().toISOString(),
        refresh_after: nextUtcEntityIndexRefresh(),
      };
    }

    // Persist the manifest so ordinary list requests avoid KV.list().
    try {
      await env.SESSIONS.put(indexKey, JSON.stringify(manifest));
    } catch (error) {
      console.error("Unable to save entity ID index for", name, error?.message || error);
    }
  }

  const backupById = backupRows ? new Map(backupRows.map((row) => [String(row.id), row])) : null;
  const rows = await Promise.all(ids.map(async (id) => {
    try {
      const raw = await env.SESSIONS.get(entityKey(name, id));
      return raw ? JSON.parse(raw) : (backupById?.get(String(id)) || null);
    } catch (error) {
      if (backupById?.has(String(id))) return backupById.get(String(id));
      throw error;
    }
  }));
  return rows.filter(Boolean);
}
async function purgePublicEntityCache(ctx, name) {
  if (!PUBLIC_READ.has(name)) return;
  try {
    const result = await ctx.cache.purge({ tags: ["entity-list-" + name] });
    if (!result?.success) {
      console.error("Public entity cache purge was not accepted for", name, result?.errors || []);
    }
  } catch (error) {
    // The TTL remains a fallback if cache purge is unavailable or rate-limited.
    console.error("Public entity cache purge failed for", name, error?.message || error);
  }
}
function entityCanRead(name, row, user) {
  if (PUBLIC_READ.has(name)) return true;
  if (!user) return false;
  if (user.admin) return true;
  if (name === "User") return row.id === user.id;
  if (OWNER_READ.has(name)) return row.created_by_id === user.id;
  return false;
}
function entityCanCreate(name, user) {
  if (name === "Download" || name === "GameRequest") return true;
  if (!user) return false;
  if (name === "User") return false; // User records are created only by the OAuth callback.
  if (ADMIN_WRITE.has(name)) return Boolean(user.admin);
  if (USER_WRITE.has(name)) return true;
  return false;
}
function entityCanChange(name, row, user) {
  if (!user) return false;
  if (user.admin) return true;
  if (name === "User") return row.id === user.id;
  return OWNER_EDIT.has(name) && row.created_by_id === user.id;
}
function entityRequired(name, data) {
  const required = {
    Game:["title"], Bundle:["title"], Publisher:["name"], Update:["title","body"],
    Favorite:["game_id"], Comment:["game_id","body"], Download:["game_id"],
    GameRequest:["title","details"], GameVote:["game_id","kind","status"],
    TeamMember:["name"], GuideSection:["title","body"], LauncherBuild:["platform"],
    VrMod:["title","mod_title"], Benchmark:["game_id","headset","fps_avg"],
    StaffMessage:["body"],
  }[name] || [];
  return required.every((field) => data[field] !== undefined && data[field] !== null && data[field] !== "");
}
function matchesFilter(row, filter) {
  return Object.entries(filter || {}).every(([key, value]) => {
    if (Array.isArray(value)) return value.includes(row[key]);
    return row[key] === value;
  });
}

// ---- Discord bot ----------------------------------------------------------
// The bot posts with its own token, kept as a Worker secret. One BotConfig
// record decides which event reaches which channel.
const DISCORD_API = "https://discord.com/api/v10";
const DISCORD_INVITE_PERMISSIONS = "216064";
const DISCORD_ROLE_NAMES = ["vrgamesping", "vrgames", "vr", "updateping", "update ping"];
const BOT_NAME = "Quest Unlocked";
const BOT_AVATAR = "https://media.db.com/images/public/6afdd17d5897428569d3106f/839e25a01_generated_image.png";

const BOT_CHANNEL_FIELDS = {
  updates: "updates_channel_id",
  leaks: "leaks_channel_id",
  new_games: "new_games_channel_id",
  requests: "requests_channel_id",
  refused_requests: "refused_requests_channel_id",
  approved_requests: "approved_requests_channel_id",
  deleted_requests: "deleted_requests_channel_id",
};

// When a channel id is not saved, the bot looks the channel up by these names.
const BOT_CHANNEL_NAMES = {
  updates: ["updates", "site-updates", "announcements"],
  new_games: ["new-games", "newgames", "games"],
  leaks: ["leaks", "leak"],
  requests: ["requests", "game-requests"],
  approved_requests: ["approved-requests", "approved requests"],
  refused_requests: ["refused-requests", "refused requests"],
  deleted_requests: ["deleted-requests", "deleted requests"],
};

const BOT_DEFAULTS = {
  enabled: true,
  bot_name: BOT_NAME,
  bot_avatar_url: BOT_AVATAR,
  include_image: true,
  ping_role: true,
  updates_channel_id: "",
  new_games_channel_id: "",
  leaks_channel_id: "",
  requests_channel_id: "",
  refused_requests_channel_id: "",
  approved_requests_channel_id: "",
  deleted_requests_channel_id: "",
  updates_events: ["Game update", "Digest", "Site online"],
  leaks_events: ["New game", "Game update"],
};

async function readBotConfig(env) {
  try {
    const rows = await listEntities(env, "BotConfig");
    const saved = rows
      .filter(Boolean)
      .sort((a, b) => String(b.updated_date || "").localeCompare(String(a.updated_date || "")))[0];
    return { ...BOT_DEFAULTS, ...(saved || {}) };
  } catch {
    return { ...BOT_DEFAULTS };
  }
}

const siteBase = (env) => (env.SITE_URL || "https://quest-unlocked.github.io").replace(/\/+$/, "");
const httpUrl = (value) => (/^https?:\/\//i.test(String(value || "").trim()) ? String(value).trim() : "");
const clip = (value, max) => (value ? String(value).slice(0, max) : value);
const botAuthor = (config) => ({
  name: clip(config.bot_name || BOT_NAME, 256),
  icon_url: httpUrl(config.bot_avatar_url) || undefined,
});
const botFooter = (config, label) => ({
  text: `${clip(config.bot_name || BOT_NAME, 200)} • ${label}`,
  icon_url: httpUrl(config.bot_avatar_url) || undefined,
});

// One message through the bot's own token. Discord's answer is kept so a wrong
// token, a wrong channel id and a missing permission read differently.
async function discordSend(env, channelId, payload) {
  const token = env.DISCORD_BOT_TOKEN || "";
  if (!token) {
    return { ok: false, detail: "No bot token is saved. Add DISCORD_BOT_TOKEN as a Worker secret: npx wrangler secret put DISCORD_BOT_TOKEN" };
  }
  if (!channelId) {
    return { ok: false, detail: "This channel has no id saved yet. Paste the channel id in the bot settings." };
  }
  try {
    const response = await fetch(DISCORD_API + "/channels/" + encodeURIComponent(channelId) + "/messages", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bot " + token },
      body: JSON.stringify(payload),
    });
    if (response.ok) return { ok: true, detail: "Discord accepted the message." };
    const text = await response.text().catch(() => "");
    const hint = response.status === 401
      ? " The bot token is wrong."
      : response.status === 403
        ? " The bot is not allowed to post in that channel."
        : response.status === 404
          ? " The channel id is wrong, or the bot is not in that server."
          : "";
    return { ok: false, detail: "Discord answered " + response.status + "." + hint + (text ? " " + text.slice(0, 160) : "") };
  } catch (error) {
    return { ok: false, detail: "Discord could not be reached (" + (error?.message || error) + ")." };
  }
}

const roleKey = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

// The role an announcement tags. The saved id wins while it still belongs to the
// channel's server; otherwise the role is looked up by name there.
async function discordPingRole(env, config, channelId) {
  if (config.ping_role === false) return "";
  const saved = env.DISCORD_PING_ROLE_ID || "";
  const token = env.DISCORD_BOT_TOKEN || "";
  if (!token || !channelId) return saved;
  const auth = { authorization: "Bot " + token };
  try {
    const channel = await fetch(DISCORD_API + "/channels/" + encodeURIComponent(channelId), { headers: auth });
    if (!channel.ok) return saved;
    const { guild_id: guildId } = await channel.json();
    if (!guildId) return saved;
    const rolesResponse = await fetch(DISCORD_API + "/guilds/" + encodeURIComponent(guildId) + "/roles", { headers: auth });
    if (!rolesResponse.ok) return saved;
    const roles = await rolesResponse.json();
    if (!Array.isArray(roles)) return saved;
    if (saved && roles.some((role) => role.id === saved)) return saved;
    for (const name of DISCORD_ROLE_NAMES) {
      const match = roles.find((role) => roleKey(role.name) === roleKey(name));
      if (match) return match.id;
    }
    return saved;
  } catch {
    return saved;
  }
}

// The servers the bot is in. Used to find a channel by name when no id is saved.
async function botGuildIds(env) {
  const token = env.DISCORD_BOT_TOKEN || "";
  if (!token) return [];
  try {
    const response = await fetch(DISCORD_API + "/users/@me/guilds", { headers: { authorization: "Bot " + token } });
    if (!response.ok) return [];
    const guilds = await response.json();
    return Array.isArray(guilds) ? guilds.map((guild) => guild.id).filter(Boolean) : [];
  } catch {
    return [];
  }
}

async function discordChannels(env) {
  const token = env.DISCORD_BOT_TOKEN || "";
  if (!token) return [];
  const channels = [];
  for (const guildId of await botGuildIds(env)) {
    try {
      const response = await fetch(DISCORD_API + "/guilds/" + encodeURIComponent(guildId) + "/channels", {
        headers: { authorization: "Bot " + token },
      });
      if (!response.ok) continue;
      const rows = await response.json();
      if (Array.isArray(rows)) channels.push(...rows.filter((row) => [0, 5, 15].includes(row.type)));
    } catch {
      // Try the next server.
    }
  }
  return channels;
}

// A saved channel id wins. Without one, the channel is found by name.
async function resolveBotChannel(env, config, key) {
  const saved = config?.[BOT_CHANNEL_FIELDS[key]] || "";
  if (saved) return saved;
  const names = BOT_CHANNEL_NAMES[key] || [];
  if (!names.length) return "";
  const channels = await discordChannels(env);
  for (const name of names) {
    const match = channels.find((channel) => roleKey(channel.name) === roleKey(name));
    if (match) return match.id;
  }
  return "";
}

async function sendWithPing(env, config, channelId, payload, ping = true) {
  let body = payload;
  if (ping && !payload.content) {
    const role = await discordPingRole(env, config, channelId);
    if (role) body = { ...payload, content: "<@&" + role + ">", allowed_mentions: { parse: ["roles"] } };
  }
  return discordSend(env, channelId, body);
}

// Post to a set of channels by name. Channels that cannot be found are skipped.
async function postDiscord(env, config, channelKeys, payload, { ping = true } = {}) {
  if (!config || config.enabled === false) return 0;
  let sent = 0;
  for (const key of channelKeys) {
    const id = await resolveBotChannel(env, config, key);
    if (!id) continue;
    const result = await sendWithPing(env, config, id, payload, ping);
    if (result.ok) sent += 1;
  }
  return sent;
}

const wantsEvent = (config, channel, event) => (config[`${channel}_events`] || []).includes(event);

function newGamePayload(env, config, game) {
  const pageUrl = siteBase(env) + "/games/" + encodeURIComponent(game.id || "");
  const mirror = (game.mirrors || []).find(
    (item) => /gofile/i.test(item?.label || "") || /gofile/i.test(item?.url || "")
  );
  const download = httpUrl(mirror?.url) || httpUrl(game.download_url);
  const links = download
    ? "[Download here](" + download + ")"
    : "Visit the [game page](" + pageUrl + ") for download links.";
  return {
    embeds: [
      {
        author: botAuthor(config),
        title: "🎮 New Game Added!",
        url: pageUrl,
        description: `**${clip(game.title || "A new game", 250)}** has just been added to our collection! Visit the game page to learn more. ✨`,
        color: 0x23a559,
        fields: [
          {
            name: "📋 Game Information",
            value: clip(
              `🎯 Genres: ${(game.genres || []).join(", ") || "Not specified"}\n🧑‍💻 Developer: ${game.developer || "Not specified"}`,
              1024
            ),
            inline: true,
          },
          { name: "💿 Version", value: clip(game.version ? "Build " + game.version : "Not specified", 1024), inline: true },
          { name: "🌐 Links", value: clip(links, 1024), inline: true },
        ],
        footer: botFooter(config, "New Game Alert"),
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

function gameUpdatePayload(env, config, game, changed = []) {
  const pageUrl = siteBase(env) + "/games/" + encodeURIComponent(game.id || "");
  return {
    embeds: [
      {
        author: botAuthor(config),
        title: "🔄 Game Updated",
        url: pageUrl,
        description: `**${clip(game.title || "A game", 250)}** has been updated. What's fresh on ${clip(config.bot_name || BOT_NAME, 100)} today.`,
        color: 0x00a8fc,
        fields: [
          {
            name: "📋 Game Information",
            value: clip(`🧑‍💻 Developer: ${game.developer || "Not specified"}\n💿 Version: ${game.version ? "Build " + game.version : "Not specified"}`, 1024),
            inline: true,
          },
          { name: "🌐 Links", value: clip(`Visit the [game page](${pageUrl}) for download links.`, 1024), inline: true },
          ...(changed.length ? [{ name: "✏️ What Changed", value: clip(changed.join(", "), 1024), inline: false }] : []),
        ],
        footer: botFooter(config, "Updates"),
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

// A store link pasted into a request's details, shown as the "Store Page" line.
const storeLink = (request) => String(request?.details || "").match(/https?:\/\/[^\s)]+/i)?.[0] || "";

function requestGameInfo(request) {
  const store = storeLink(request);
  return clip(
    `Title: ${request.title || "Unknown"}\nRequested By: ${request.requester_name || "Unknown"}${store ? `\nStore Page: [View store](${store})` : ""}`,
    1024
  );
}

function newRequestPayload(env, config, request) {
  const store = storeLink(request);
  return {
    embeds: [
      {
        author: botAuthor(config),
        title: "🕹️ New Game Request 🕹️",
        url: siteBase(env) + "/requests",
        description: clip(
          `A New Adventure Awaits! ✨\n**${clip(request.title, 250)}** has entered the arena! Your support can make this dream a reality.`,
          4000
        ),
        color: 0x00a8fc,
        fields: [
          { name: "🎮 Game Information", value: clip(`Title: ${request.title || "Unknown"}${store ? `\nStore Page: [View store](${store})` : ""}`, 1024) },
          { name: "👤 Request Details", value: clip(`Submitted By: ${request.requester_name || "Unknown"}\nRequest ID: ${(request.id || "").slice(-8) || "—"}`, 1024), inline: true },
          { name: "📊 Status", value: "Status: Awaiting review", inline: true },
        ],
        footer: botFooter(config, "Game Request System"),
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

const REQUEST_KINDS = {
  approved: { label: "Request Approved", color: 0x23a559, icon: "🎉", status: "Approved" },
  refused: { label: "Request Refused", color: 0xed4245, icon: "💔", status: "Rejected" },
  deleted: { label: "Request Deleted", color: 0x64748b, icon: "🗑️", status: "Deleted" },
};

function requestStatusPayload(env, config, kind, request) {
  const meta = REQUEST_KINDS[kind];
  const description = kind === "approved"
    ? "🎉 The community united, and this request has been **approved**! The game is being added to the library. 🌟"
    : kind === "refused"
      ? "Request Update 💔\nThis request did not meet our current requirements. It stays visible with its reason, and the game can be requested again later."
      : "🗑️ Request Removed 🗑️\nThis game request has been removed from our system. Questions? Our moderators are here to help! 💫";
  return {
    embeds: [
      {
        author: botAuthor(config),
        title: clip(`${meta.icon} Status Update: ${request.title || "Request"} ${meta.icon}`, 256),
        url: siteBase(env) + "/requests",
        description: clip(description, 4000),
        color: meta.color,
        fields: [
          { name: "📊 Final Status", value: `Final Status: **${meta.status}**` },
          { name: "🎮 Game Information", value: requestGameInfo(request) },
        ],
        footer: botFooter(config, "Status: " + meta.status),
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

// A post built from the newest games, for the panel's one-click Auto-write.
function libraryPayload(env, config, games) {
  const list = (games || []).filter(Boolean).slice(0, 10);
  const lines = list.map((game) => {
    const download = httpUrl(game.download_url);
    return "• **" + clip(game.title || "Untitled", 120) + "**" + (game.version ? " — `" + game.version + "`" : "") + (download ? " — [download](" + download + ")" : "");
  });
  const cover = list.map((game) => httpUrl(game.image_url)).find(Boolean);
  return {
    embeds: [
      {
        author: botAuthor(config),
        title: list.length === 1 ? "A new build on the site" : "The " + list.length + " newest builds on the site",
        url: siteBase(env) + "/",
        description: clip("Fresh from the library:\n\n" + lines.join("\n"), 4000),
        color: 0x23a559,
        image: cover ? { url: cover } : undefined,
        footer: botFooter(config, "New Game Alert"),
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

// ---- Website update digest -------------------------------------------------
// One short summary instead of many posts: the bot posts it when enough games
// changed since the last digest, or when an admin asks for it.
const DIGEST_DAYS = 7;
const DIGEST_MIN_CHANGES = 3;

function siteDigestPayload(env, config, added, changed, days) {
  const pageLink = (game) =>
    "• **" + clip(game.title || "Untitled", 120) + "**" +
    (game.version ? " — `" + clip(game.version, 60) + "`" : "") +
    " — [page](" + siteBase(env) + "/games/" + encodeURIComponent(game.id || "") + ")";
  const total = added.length + changed.length;
  const list = (rows) => clip(rows.slice(0, 10).map(pageLink).join("\n"), 1024);
  const fields = [];
  if (added.length) fields.push({ name: "🆕 New games (" + added.length + ")", value: list(added) });
  if (changed.length) fields.push({ name: "🔄 Updated games (" + changed.length + ")", value: list(changed) });
  return {
    embeds: [
      {
        author: botAuthor(config),
        title: clip("📦 Website update — " + total + (total === 1 ? " change" : " changes"), 256),
        url: siteBase(env) + "/",
        description: clip("Here is everything that changed on the site in the last " + days + " days.", 4000),
        color: 0x8b5cf6,
        fields,
        footer: botFooter(config, "Website update"),
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

async function postSiteDigest(env, { force = false } = {}) {
  const config = await readBotConfig(env);
  if (!wantsEvent(config, "updates", "Digest")) {
    return { ok: false, skipped: true, detail: "The Digest event is turned off for the updates channel." };
  }
  const days = Number(config.digest_days) > 0 ? Number(config.digest_days) : DIGEST_DAYS;
  const min = Number(config.digest_min_changes) > 0 ? Number(config.digest_min_changes) : DIGEST_MIN_CHANGES;
  const windowStart = new Date(Date.now() - days * 86400000).toISOString();
  const lastRaw = env.SESSIONS ? await env.SESSIONS.get("bot:digest:last") : null;
  const since = lastRaw && Date.parse(lastRaw) > Date.parse(windowStart) ? lastRaw : windowStart;

  const games = await listEntities(env, "Game");
  const live = games.filter((game) => game && game.status !== "Draft" && game.status !== "Archived");
  const added = live.filter((game) => String(game.created_date || "") > since);
  const changed = live.filter((game) => String(game.updated_date || "") > since && !added.includes(game));
  const total = added.length + changed.length;

  if (!force && total < min) {
    return {
      ok: true,
      skipped: true,
      changes: total,
      detail: "Only " + total + (total === 1 ? " change" : " changes") + " since the last digest. The bot posts a digest when " + min + " or more change.",
    };
  }
  if (!total) return { ok: false, skipped: true, changes: 0, detail: "Nothing changed, so there is no digest to post." };

  const channelId = await resolveBotChannel(env, config, "updates");
  if (!channelId) return { ok: false, detail: "The updates channel was not found. Paste its id in the bot settings." };
  const result = await sendWithPing(env, config, channelId, siteDigestPayload(env, config, added, changed, days), true);
  if (!result.ok) return result;
  if (env.SESSIONS) await env.SESSIONS.put("bot:digest:last", new Date().toISOString());
  return { ok: true, detail: result.detail, changes: total, channel_id: channelId };
}

function manualPayload(config, message, imageUrl) {
  const text = String(message || "").slice(0, 3800);
  const image = httpUrl(imageUrl);
  if (!image && text.length <= 1900) return { content: text };
  return {
    embeds: [
      {
        author: botAuthor(config),
        description: text,
        color: 0x00a8fc,
        image: image ? { url: image } : undefined,
        footer: botFooter(config, "Announcement"),
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

async function readBotIdentity(env) {
  const token = env.DISCORD_BOT_TOKEN || "";
  if (!token) return { ok: false, detail: "No bot token is saved. Add DISCORD_BOT_TOKEN as a Worker secret: npx wrangler secret put DISCORD_BOT_TOKEN" };
  try {
    const response = await fetch(DISCORD_API + "/users/@me", { headers: { authorization: "Bot " + token } });
    if (!response.ok) {
      return { ok: false, detail: "Discord answered " + response.status + " for this token." + (response.status === 401 ? " The token is wrong." : "") };
    }
    const bot = await response.json();
    return {
      ok: true,
      id: bot.id,
      username: bot.username,
      invite_url: "https://discord.com/oauth2/authorize?client_id=" + bot.id + "&scope=bot&permissions=" + DISCORD_INVITE_PERMISSIONS,
    };
  } catch (error) {
    return { ok: false, detail: "Discord could not be reached (" + (error?.message || error) + ")." };
  }
}

// Best-effort announcements. They never block or fail the request that caused them.
async function announceNewGame(env, game) {
  if (!game || game.status === "Draft" || game.status === "Archived") return;
  const config = await readBotConfig(env);
  const channels = ["new_games"];
  if (wantsEvent(config, "leaks", "New game")) channels.push("leaks");
  await postDiscord(env, config, channels, newGamePayload(env, config, game), { ping: true });
}

async function announceGameUpdate(env, previous, next) {
  if (!next || next.status === "Draft" || next.status === "Archived") return;
  const changed = [];
  if ((previous?.version || "") !== (next.version || "")) changed.push(next.version ? "build " + next.version : "build removed");
  if (JSON.stringify(previous?.mirrors || []) !== JSON.stringify(next.mirrors || [])) changed.push("download links");
  if ((previous?.download_url || "") !== (next.download_url || "")) changed.push("main download");
  if (!changed.length) return;
  const config = await readBotConfig(env);
  const channels = [];
  if (wantsEvent(config, "updates", "Game update")) channels.push("updates");
  if (wantsEvent(config, "leaks", "Game update")) channels.push("leaks");
  await postDiscord(env, config, channels, gameUpdatePayload(env, config, next, changed), { ping: true });
}

async function announceNewRequest(env, request) {
  if (!request) return;
  const config = await readBotConfig(env);
  await postDiscord(env, config, ["requests"], newRequestPayload(env, config, request), { ping: false });
}

async function announceRequestStatus(env, request, status) {
  const kind = status === "Shipped" ? "approved" : status === "Declined" ? "refused" : "";
  if (!request || !kind) return;
  const config = await readBotConfig(env);
  await postDiscord(env, config, [kind + "_requests"], requestStatusPayload(env, config, kind, request), { ping: false });
}

async function announceRequestDeleted(env, request) {
  if (!request) return;
  const config = await readBotConfig(env);
  await postDiscord(env, config, ["deleted_requests"], requestStatusPayload(env, config, "deleted", request), { ping: false });
}

function storageRepo(env) {
  if (!env.GH_STORAGE_REPO || !/^[^/]+\/[^/]+$/.test(env.GH_STORAGE_REPO)) throw new Error("GH_STORAGE_REPO is not configured.");
  return env.GH_STORAGE_REPO;
}

export default {
  async fetch(request, env, ctx) {
    const headers = cors(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    const url = new URL(request.url);
    if (["POST", "PUT", "DELETE", "PATCH"].includes(request.method)) {
      const origin = request.headers.get("Origin") || "";
      const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((v) => v.trim()).filter(Boolean);
      if (!allowed.includes(origin)) return json({ error: "Origin not allowed." }, 403, headers);
    }
    try {
      if (url.pathname === "/api/health" && request.method === "GET") {
        let database = false;
        try {
          if (env.SESSIONS) {
            await env.SESSIONS.get("health:probe");
            database = true;
          }
        } catch {
          // The health answer already reports database: false.
        }
        return json({ ok: true, database, service: "quest-unlocked-api", checked_at: new Date().toISOString() }, 200, headers);
      }

      if (url.pathname === "/api/auth/login" && request.method === "GET") {
        if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.SESSIONS) throw new Error("Google OAuth or KV session configuration is missing.");
        const state = randomId();
        await env.SESSIONS.put("oauth:" + state, "1", { expirationTtl: 600 });
        const redirect = new URL("https://accounts.google.com/o/oauth2/v2/auth");
        redirect.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
        redirect.searchParams.set("redirect_uri", env.GOOGLE_CALLBACK_URL || new URL("/api/auth/callback", url.origin).toString());
        redirect.searchParams.set("response_type", "code");
        redirect.searchParams.set("scope", "openid email profile");
        redirect.searchParams.set("state", state);
        redirect.searchParams.set("prompt", "select_account");
        return new Response(null, { status: 302, headers: { location: redirect.toString(), "set-cookie": setCookie("qu_oauth_state", state, 600), "cache-control": "no-store" } });
      }

      if (url.pathname === "/api/auth/callback" && request.method === "GET") {
        const state = url.searchParams.get("state") || "";
        if (!state || state !== cookie(request, "qu_oauth_state") || !(await env.SESSIONS.get("oauth:" + state))) return json({ error: "Invalid or expired sign-in request." }, 400, headers);
        await env.SESSIONS.delete("oauth:" + state);
        const code = url.searchParams.get("code");
        if (!code) return json({ error: "Google did not return an authorization code." }, 400, headers);
        const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: env.GOOGLE_CALLBACK_URL || new URL("/api/auth/callback", url.origin).toString(), grant_type: "authorization_code" }),
        });
        const token = await tokenResponse.json();
        if (!token.access_token) return json({ error: "Google sign-in failed." }, 401, headers);
        const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
          headers: { authorization: "Bearer " + token.access_token },
        });
        if (!profileResponse.ok) return json({ error: "Could not read your Google profile." }, 401, headers);
        const profile = await profileResponse.json();
        if (!profile.email || profile.email_verified !== true) return json({ error: "A verified Google email is required." }, 403, headers);
        const admins = (env.ADMIN_EMAILS || "").split(",").map((v) => v.trim().toLowerCase()).filter(Boolean);
        const isOwner = profile.email.toLowerCase() === (env.OWNER_EMAIL || "").trim().toLowerCase();
        // The owner changed email after the Base44 export. If the configured
        // owner signs in with the new address, retain the original owner profile.
        const legacy = (await legacyProfile(profile.email)) ||
          (isOwner ? await legacyProfile("masonrleatherman629@gmail.com") : null);
        const existingUser = await readEntity(env, "User", profile.sub);
        const isAdmin = isOwner || admins.includes(profile.email.toLowerCase()) ||
          (legacy?.role || "").toLowerCase() === "admin" || existingUser?.role === "admin";
        const sessionId = randomId();
        const user = {
          id: profile.sub,
          email: profile.email,
          name: existingUser?.name || legacy?.full_name || profile.name || profile.email.split("@")[0],
          display_name: existingUser?.display_name || (isOwner
            ? (env.OWNER_DISPLAY_NAME || legacy?.display_name || profile.name || profile.email.split("@")[0])
            : (legacy?.display_name || profile.name || "")),
          avatar_url: existingUser?.avatar_url || legacy?.avatar_url || profile.picture || "",
          role: isAdmin ? "admin" : "user",
          admin: isAdmin,
          status: existingUser?.status || legacy?.status || "active",
          discord_username: existingUser?.discord_username || legacy?.discord_username || "",
          discord_name: existingUser?.discord_name || legacy?.discord_name || "",
          discord_avatar_url: existingUser?.discord_avatar_url || legacy?.discord_avatar_url || "",
          play_languages: existingUser?.play_languages || (legacy?.play_languages ? legacy.play_languages.split(",").map((v) => v.trim()).filter(Boolean) : []),
          legacy_account: Boolean(existingUser?.legacy_account || legacy),
        };
        if (user.status && user.status.toLowerCase() !== "active") return json({ error: "This account is not active. Contact an administrator." }, 403, headers);
        const now = new Date().toISOString();
        await env.SESSIONS.put(entityKey("User", user.id), JSON.stringify({
          ...user,
          created_by_id: user.id,
          created_date: existingUser?.created_date || now,
          updated_date: now,
        }));
        await updateEntityIndex(env, "User", { add: [user.id] });
        await env.SESSIONS.put("session:" + sessionId, JSON.stringify(user), { expirationTtl: SESSION_TTL });
        const destination = env.SITE_URL || "https://masonrleatherman629-byte.github.io/quest-unlocked.github.io/";
        return new Response(null, { status: 302, headers: { location: destination, "set-cookie": setCookie("qu_session", sessionId, SESSION_TTL), "cache-control": "no-store" } });
      }

      if (url.pathname === "/api/discord/config" && request.method === "GET") {
        return json({ configured: Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET) }, 200, headers);
      }

      if (url.pathname === "/api/discord/connect" && request.method === "GET") {
        const auth = await requireUser(request, env);
        if (auth.error) return auth.error;
        if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET) {
          return json({ error: "Discord linking is not configured yet. Add DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET to the Worker, then set the callback URL in the Discord Developer Portal." }, 503, headers);
        }
        const state = randomId();
        await env.SESSIONS.put("discord-oauth:" + state, JSON.stringify({ user_id: auth.user.id }), { expirationTtl: 600 });
        const redirect = new URL("https://discord.com/oauth2/authorize");
        redirect.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
        redirect.searchParams.set("redirect_uri", env.DISCORD_CALLBACK_URL || new URL("/api/discord/callback", url.origin).toString());
        redirect.searchParams.set("response_type", "code");
        redirect.searchParams.set("scope", "identify");
        redirect.searchParams.set("state", state);
        return new Response(null, { status: 302, headers: { location: redirect.toString(), "set-cookie": setCookie("qu_discord_state", state, 600), "cache-control": "no-store" } });
      }

      if (url.pathname === "/api/discord/callback" && request.method === "GET") {
        const state = url.searchParams.get("state") || "";
        const cookieState = cookie(request, "qu_discord_state");
        const stateRaw = state && state === cookieState ? await env.SESSIONS.get("discord-oauth:" + state) : null;
        if (!stateRaw) return json({ error: "Invalid or expired Discord linking request." }, 400, headers);
        await env.SESSIONS.delete("discord-oauth:" + state);
        const stateData = JSON.parse(stateRaw);
        const sessionId = cookie(request, "qu_session");
        const sessionRaw = sessionId ? await env.SESSIONS.get("session:" + sessionId) : null;
        if (!sessionRaw || JSON.parse(sessionRaw).id !== stateData.user_id) return json({ error: "Your Quest Unlocked session expired. Sign in again." }, 401, headers);
        const code = url.searchParams.get("code");
        if (!code) return json({ error: "Discord authorization was not completed." }, 400, headers);
        const redirectUri = env.DISCORD_CALLBACK_URL || new URL("/api/discord/callback", url.origin).toString();
        const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ client_id: env.DISCORD_CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: "authorization_code", code, redirect_uri: redirectUri }),
        });
        const token = await tokenResponse.json();
        if (!token.access_token) return json({ error: "Discord sign-in could not be completed." }, 401, headers);
        const discordResponse = await fetch("https://discord.com/api/users/@me", { headers: { authorization: "Bearer " + token.access_token } });
        if (!discordResponse.ok) return json({ error: "Could not read your Discord profile." }, 502, headers);
        const discord = await discordResponse.json();
        const user = await readEntity(env, "User", stateData.user_id);
        if (!user) return json({ error: "Quest Unlocked account not found." }, 404, headers);
        const avatar = discord.avatar ? "https://cdn.discordapp.com/avatars/" + discord.id + "/" + discord.avatar + ".png?size=128" : "";
        user.discord_username = discord.username || "";
        user.discord_name = discord.global_name || discord.username || "";
        user.discord_avatar_url = avatar;
        user.updated_date = new Date().toISOString();
        await env.SESSIONS.put(entityKey("User", user.id), JSON.stringify(user));
        const session = JSON.parse(sessionRaw);
        session.discord_username = user.discord_username;
        session.discord_name = user.discord_name;
        session.discord_avatar_url = user.discord_avatar_url;
        await env.SESSIONS.put("session:" + sessionId, JSON.stringify(session), { expirationTtl: SESSION_TTL });
        const siteBase = env.SITE_URL || url.origin;
        return new Response(null, { status: 302, headers: { location: (siteBase.endsWith("/") ? siteBase.slice(0, -1) : siteBase) + "/profile", "set-cookie": clearCookie("qu_discord_state"), "cache-control": "no-store" } });
      }

      if (url.pathname === "/api/discord/disconnect" && request.method === "POST") {
        const auth = await requireUser(request, env);
        if (auth.error) return auth.error;
        const user = await readEntity(env, "User", auth.user.id);
        if (user) {
          user.discord_username = "";
          user.discord_name = "";
          user.discord_avatar_url = "";
          user.updated_date = new Date().toISOString();
          await env.SESSIONS.put(entityKey("User", user.id), JSON.stringify(user));
        }
        const sessionId = cookie(request, "qu_session");
        const session = sessionId ? JSON.parse((await env.SESSIONS.get("session:" + sessionId)) || "{}") : null;
        if (session) {
          session.discord_username = "";
          session.discord_name = "";
          session.discord_avatar_url = "";
          await env.SESSIONS.put("session:" + sessionId, JSON.stringify(session), { expirationTtl: SESSION_TTL });
        }
        return json({ ok: true }, 200, headers);
      }

      if (url.pathname === "/api/bot/identity" && request.method === "GET") {
        const auth = await requireUser(request, env, true);
        if (auth.error) return auth.error;
        return json(await readBotIdentity(env), 200, headers);
      }

      if (url.pathname === "/api/bot/test" && request.method === "POST") {
        const auth = await requireUser(request, env, true);
        if (auth.error) return auth.error;
        const body = await request.json().catch(() => ({}));
        const channel = String(body.channel || "");
        if (!BOT_CHANNEL_FIELDS[channel]) return json({ error: "Unknown bot channel." }, 400, headers);
        const config = await readBotConfig(env);
        const target = await resolveBotChannel(env, config, channel);
        if (!target) return json({ error: "No channel is set for " + channel + ". Paste its id in the bot settings." }, 400, headers);
        const result = await discordSend(env, target, {
          content: "Bot test from " + (config.bot_name || BOT_NAME) + " — this channel is connected.",
        });
        if (!result.ok) return json({ error: result.detail }, 502, headers);
        return json({ ok: true, detail: result.detail, channel }, 200, headers);
      }

      if (url.pathname === "/api/bot/message" && request.method === "POST") {
        const auth = await requireUser(request, env, true);
        if (auth.error) return auth.error;
        const body = await request.json().catch(() => ({}));
        const channel = String(body.channel || "");
        if (!BOT_CHANNEL_FIELDS[channel]) return json({ error: "Unknown bot channel." }, 400, headers);
        const message = String(body.message || "").trim();
        if (!message) return json({ error: "Type a message to send." }, 400, headers);
        if (message.length > 3800) return json({ error: "The message is too long. Keep it under 3800 characters." }, 400, headers);
        const config = await readBotConfig(env);
        const target = await resolveBotChannel(env, config, channel);
        if (!target) return json({ error: "No channel is set for " + channel + ". Paste its id in the bot settings." }, 400, headers);
        const result = await discordSend(env, target, manualPayload(config, message, body.image_url));
        if (!result.ok) return json({ error: result.detail }, 502, headers);
        return json({ ok: true, detail: result.detail, channel, messages: 1 }, 200, headers);
      }

      if (url.pathname === "/api/bot/auto" && request.method === "POST") {
        const auth = await requireUser(request, env, true);
        if (auth.error) return auth.error;
        const body = await request.json().catch(() => ({}));
        const channel = String(body.channel || "updates");
        if (!BOT_CHANNEL_FIELDS[channel]) return json({ error: "Unknown bot channel." }, 400, headers);
        const config = await readBotConfig(env);
        const games = (await listEntities(env, "Game"))
          .filter((game) => game && game.status !== "Draft" && game.status !== "Archived")
          .sort((a, b) => String(b.created_date || "").localeCompare(String(a.created_date || "")))
          .slice(0, 10);
        if (!games.length) return json({ error: "The library is empty, so there is nothing to write about yet." }, 400, headers);
        const target = await resolveBotChannel(env, config, channel);
        if (!target) return json({ error: "No channel is set for " + channel + ". Paste its id in the bot settings." }, 400, headers);
        const result = await discordSend(env, target, libraryPayload(env, config, games));
        if (!result.ok) return json({ error: result.detail }, 502, headers);
        return json({ ok: true, detail: result.detail, channel, messages: 1 }, 200, headers);
      }

      if (url.pathname === "/api/bot/digest" && request.method === "POST") {
        const auth = await requireUser(request, env, true);
        if (auth.error) return auth.error;
        const body = await request.json().catch(() => ({}));
        const result = await postSiteDigest(env, { force: body.force !== false });
        if (!result.ok) return json({ error: result.detail, ...result }, result.skipped ? 400 : 502, headers);
        return json(result, 200, headers);
      }

      if (url.pathname === "/api/auth/me" && request.method === "GET") {
        return json({ user: await currentUser(request, env) }, 200, headers);
      }
      if (url.pathname === "/api/auth/logout" && request.method === "POST") {
        const id = cookie(request, "qu_session");
        if (id) await env.SESSIONS.delete("session:" + id);
        return json({ ok: true }, 200, { ...headers, "set-cookie": clearCookie("qu_session") });
      }



      if (url.pathname === "/api/admin/quest-store/lookup" && request.method === "POST") {
        const user = await currentUser(request, env);
        if (!user?.admin) return json({ error: "Administrator permission required." }, user ? 403 : 401, headers);
        const body = await request.json().catch(() => ({}));
        const title = String(body.title || "").trim().slice(0,120);
        if (!title) return json({ error: "Enter a game title." }, 400, headers);
        try {
          const slug = findQsdbSlug(await qsdbSlugs(), title);
          const page = slug ? await qsdbPage(slug) : null;
          if (!page) return json({ found: false, store_status: "Not on store", rating: null, rating_count: null, store_url: null, player_modes: [], players: "" }, 200, headers);
          const listing = page.listing;
          const offers = Array.isArray(listing.offers) ? listing.offers : listing.offers ? [listing.offers] : [];
          const modes = (Array.isArray(listing.playMode) ? listing.playMode : [listing.playMode]).filter(Boolean).map(String);
          const single = modes.some((v) => /SinglePlayer/i.test(v)), multi = modes.some((v) => /MultiPlayer/i.test(v));
          return json({ found: true, source: "Quest Store DB", store_status: offers.some((v) => String(v.availability || "").endsWith("InStock")) ? "Published" : offers.length ? "Coming soon" : "Not on store", rating: typeof listing.aggregateRating?.ratingValue === "number" ? listing.aggregateRating.ratingValue : null, rating_count: typeof listing.aggregateRating?.ratingCount === "number" ? listing.aggregateRating.ratingCount : null, store_url: offers[0]?.url || null, player_modes: [], players: single && multi ? "Both" : multi ? "Multiplayer" : single ? "Single player" : "" }, 200, headers);
        } catch (error) { return json({ error: error.message || "Quest Store lookup failed." }, 502, headers); }
      }
      if (url.pathname === "/api/admin/quest-store/import-link" && request.method === "POST") {
        const user = await currentUser(request, env);
        if (!user?.admin) return json({ error: "Administrator permission required." }, user ? 403 : 401, headers);
        const body = await request.json().catch(() => ({}));
        let target;
        try { target = safeImportUrl(String(body.url || "")); } catch (error) { return json({ error: error.message }, 400, headers); }
        const slugParts = target.pathname.split("/").filter(Boolean).map((v) => v.replace(/\.html?$/i,""));
        let slug = slugParts.pop() || "";
        if (/^\d+$/.test(slug)) slug = (slugParts.pop() || "").replace(/-\d+$/,"") || slug;
        else slug = slug.replace(/-\d+$/,"");
        try {
          if (slug.length >= 3) {
            const slugs = await qsdbSlugs();
            const match = findQsdbSlug(slugs, slug) || [...slugs.values()].find((v) => v.endsWith("-" + slug)) || null;
            const details = match ? await qsdbDetails(match, url.origin) : null;
            if (details) return json(details, 200, headers);
          }
          const html = await fetchImportHtml(target.toString());
          const raw = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
          let listing = {};
          if (raw) { try { const parsed = JSON.parse(raw); listing = parsed["@graph"]?.[0] || parsed; } catch { /* not JSON-LD */ } }
          const offers = Array.isArray(listing.offers) ? listing.offers : listing.offers ? [listing.offers] : [];
          const modes = (Array.isArray(listing.playMode) ? listing.playMode : [listing.playMode]).filter(Boolean).map(String);
          const images = (Array.isArray(listing.image) ? listing.image : [listing.image]).filter((v) => typeof v === "string" && v);
          const trailer = html.match(/<video(?![^>]*\bautoplay\b)[^>]*\ssrc=["']([^"']+\.mp4[^"']*)/i)?.[1] || "";
          const genres = (Array.isArray(listing.genre) ? listing.genre : [listing.genre]).filter((v) => typeof v === "string" && v);
          const result = { title: listing.name || "", developer: listing.creator?.name || listing.author?.name || "", description: typeof listing.description === "string" ? listing.description.trim() : "", release_date: typeof listing.datePublished === "string" ? listing.datePublished.slice(0,10) : "", genres, players: modes.some((v) => /SinglePlayer/i.test(v)) && modes.some((v) => /MultiPlayer/i.test(v)) ? "Both" : modes.some((v) => /MultiPlayer/i.test(v)) ? "Multiplayer" : modes.some((v) => /SinglePlayer/i.test(v)) ? "Single player" : "", rating: typeof listing.aggregateRating?.ratingValue === "number" ? listing.aggregateRating.ratingValue : null, rating_count: typeof listing.aggregateRating?.ratingCount === "number" ? listing.aggregateRating.ratingCount : null, store_status: offers.some((v) => String(v.availability || "").endsWith("InStock")) ? "Published" : offers.length ? "Coming soon" : "Not on store", store_url: offers[0]?.url || target.toString(), image_url: qsdbImage(images[0] || "", url.origin), screenshots: images.slice(1,7).map((image) => qsdbImage(image, url.origin)), video_urls: trailer ? [new URL(trailer, target).toString()] : [] };
          if (!result.title) return json({ error: "No game details could be read from that page." }, 422, headers);
          return json(result, 200, headers);
        } catch (error) { return json({ error: error.message || "That listing could not be read." }, 502, headers); }
      }
      if (url.pathname === "/api/admin/game-versions/import" && request.method === "POST") {
        const user = await currentUser(request, env);
        if (!user?.admin) return json({ error: "Administrator permission required." }, user ? 403 : 401, headers);
        const body = await request.json().catch(() => ({}));
        let target;
        try { target = safeImportUrl(String(body.url || "")); } catch (error) { return json({ error: error.message }, 400, headers); }
        try {
          const html = await fetchImportHtml(target.toString());
          const rows = parseVersionTable(html);
          if (!rows.length) return json({ error: "No version table was found on that page." }, 400, headers);
          return json({ rows }, 200, headers);
        } catch (error) { return json({ error: error.message || "That version list could not be read." }, 502, headers); }
      }

      if (url.pathname === "/api/admin/migrate-legacy-data" && request.method === "POST") {
        const auth = await requireUser(request, env, true);
        if (auth.error) return auth.error;
        const source = "https://raw.githubusercontent.com/masonrleatherman629-byte/quest-unlocked-original-source-files/main/quest-unlocked-database-export.json";
        const response = await fetch(source, { headers: { "user-agent": "Quest-Unlocked-Migration" }, signal: AbortSignal.timeout(20000) });
        if (!response.ok) return json({ error: "The legacy database export could not be read." }, 502, headers);
        const raw = await response.text();
        if (raw.length > 2000000) return json({ error: "The legacy database export is unexpectedly large." }, 413, headers);
        let backup;
        try { backup = JSON.parse(raw); } catch { return json({ error: "The legacy database export is invalid JSON." }, 422, headers); }
        if (backup.app !== "Quest Unlocked" || !backup.records || Object.keys(backup.records).length !== 17 || Object.keys(backup.errors || {}).length) {
          return json({ error: "The legacy export failed its integrity checks." }, 422, headers);
        }
        const order = ["Publisher","Game","Bundle","Update","GuideSection","LauncherBuild","SiteConfig","TeamMember","StaffMessage","BotConfig","VrMod","Benchmark","Comment","Download","Favorite","GameVote","GameRequest"];
        const imported = {}, skipped = {};
        for (const name of order) {
          const rows = backup.records[name];
          if (!Array.isArray(rows)) return json({ error: "Missing records for " + name + "." }, 422, headers);
          imported[name] = 0; skipped[name] = 0;
          const indexAdds = [];
          for (const row of rows) {
            if (!row || typeof row !== "object" || !row.id || !entityRequired(name, row)) {
              return json({ error: "Invalid " + name + " record in legacy export." }, 422, headers);
            }
            const key = entityKey(name, String(row.id));
            if (await env.SESSIONS.get(key)) { skipped[name]++; continue; }
            await env.SESSIONS.put(key, JSON.stringify(row));
            indexAdds.push(String(row.id));
            imported[name]++;
          }
          await updateEntityIndex(env, name, { add: indexAdds });
          await purgePublicEntityCache(ctx, name);
        }
        return json({ ok: true, exported_at: backup.exported_at, imported, skipped,
          total_imported: Object.values(imported).reduce((a,b) => a+b, 0),
          total_skipped: Object.values(skipped).reduce((a,b) => a+b, 0) }, 200, headers);
      }

      if (url.pathname.startsWith("/api/entities/")) {
        const parts = url.pathname.slice("/api/entities/".length).split("/").map(decodeURIComponent);
        const name = parts[0], id = parts[1] || "";
        if (!ENTITY_NAMES.has(name) || parts.length > 2) return json({ error: "Unknown entity." }, 404, headers);
        const user = await currentUser(request, env);
        if (request.method === "GET" && !id) {
          const filterText = url.searchParams.get("filter") || "{}";
          let filter = {};
          try { filter = JSON.parse(filterText); } catch { return json({ error: "Invalid filter." }, 400, headers); }
          let rows = await listEntities(env, name);
          rows = rows.filter((row) => entityCanRead(name, row, user) && matchesFilter(row, filter));
          const sort = url.searchParams.get("sort") || "-created_date";
          const descending = sort.startsWith("-");
          const sortKey = descending ? sort.slice(1) : sort;
          rows.sort((a,b) => {
            const av = a[sortKey] ?? "", bv = b[sortKey] ?? "";
            return (av < bv ? -1 : av > bv ? 1 : 0) * (descending ? -1 : 1);
          });
          const limit = Math.max(1, Math.min(500, Number(url.searchParams.get("limit")) || 100));
          // Only public collections are edge-cached. Private collections (User,
          // Favorite, GameRequest) remain no-store and are always read per caller.
          const responseHeaders = PUBLIC_READ.has(name)
            ? {
                ...headers,
                "cloudflare-cdn-cache-control": "public, max-age=3600, stale-while-revalidate=300",
                "cache-tag": "entity-list-" + name,
              }
            : headers;
          return json({ items: rows.slice(0, limit), count: rows.length }, 200, responseHeaders);
        }
        if (request.method === "GET" && id) {
          const row = await readEntity(env, name, id);
          if (!row || !entityCanRead(name, row, user)) return json({ error: "Record not found." }, 404, headers);
          return json({ item: row }, 200, headers);
        }
        if (request.method === "POST" && !id) {
          if (!entityCanCreate(name, user)) return json({ error: "You do not have permission to create this record." }, user ? 403 : 401, headers);
          const data = await request.json();
          if (!data || typeof data !== "object" || Array.isArray(data) || !entityRequired(name, data)) return json({ error: "Required fields are missing." }, 400, headers);
          if (name === "User" && (!user || (data.id && data.id !== user.id))) return json({ error: "Invalid user record." }, 403, headers);
          const now = new Date().toISOString();
          const recordId = name === "User" ? user.id : crypto.randomUUID();
          const row = { ...data, id: recordId, created_by_id: (name === "Download" || name === "GameRequest") ? (user?.id || "") : user.id, created_date: now, updated_date: now };
          if (name === "VrMod" && !user.admin) row.approved = false;
          await env.SESSIONS.put(entityKey(name, recordId), JSON.stringify(row));
          await updateEntityIndex(env, name, { add: [recordId] });
          await purgePublicEntityCache(ctx, name);
          if (name === "Game") ctx.waitUntil(announceNewGame(env, row).catch(() => {}));
          if (name === "GameRequest") ctx.waitUntil(announceNewRequest(env, row).catch(() => {}));
          return json({ item: row }, 201, headers);
        }
        if (request.method === "PUT" && id) {
          const existing = await readEntity(env, name, id);
          if (!existing) return json({ error: "Record not found." }, 404, headers);
          if (!entityCanChange(name, existing, user)) return json({ error: "You do not have permission to edit this record." }, user ? 403 : 401, headers);
          const patch = await request.json();
          if (!patch || typeof patch !== "object" || Array.isArray(patch)) return json({ error: "Invalid record data." }, 400, headers);
          if (name === "GameRequest" && !user.admin) {
            for (const key of Object.keys(patch)) if (key !== "messages") delete patch[key];
          }
          delete patch.id; delete patch.created_by_id; delete patch.created_date; delete patch.admin; delete patch.email;
          // Only an administrator may change another member's role. Members
          // can never promote themselves, and the public API cannot set admin
          // independently of the role field.
          if (name === "User") {
            if (!user.admin || id === user.id) {
              delete patch.role;
              const editable = new Set(["display_name", "avatar_url", "play_languages", "discord_username", "discord_name", "discord_avatar_url"]);
              for (const key of Object.keys(patch)) if (!editable.has(key)) delete patch[key];
            }
            if (patch.role !== undefined && !["admin", "user"].includes(patch.role)) {
              return json({ error: "Invalid user role." }, 400, headers);
            }
          } else if (name === "GameRequest" && !user.admin) {
            // Requesters may only append conversation messages to their own request.
            const messages = patch.messages;
            const previous = existing.messages || [];
            for (const key of Object.keys(patch)) if (key !== "messages") delete patch[key];
            const preservesHistory = Array.isArray(messages) &&
              messages.length > previous.length &&
              previous.every((message, index) => JSON.stringify(message) === JSON.stringify(messages[index]));
            if (!preservesHistory) return json({ error: "Request replies must be appended without changing earlier messages." }, 400, headers);
            patch.messages = messages;
          } else if (name === "VrMod" && !user.admin) {
            // Members may maintain their own submission, but cannot self-approve it.
            delete patch.approved;
            delete patch.created_by_id;
            delete patch.id;
          } else {
            delete patch.role;
          }
          const row = { ...existing, ...patch, id: existing.id, created_by_id: existing.created_by_id, created_date: existing.created_date, updated_date: new Date().toISOString() };
          if (name === "User" && patch.role !== undefined) row.admin = patch.role === "admin";
          await env.SESSIONS.put(entityKey(name, id), JSON.stringify(row));
          await purgePublicEntityCache(ctx, name);
          if (name === "Game") ctx.waitUntil(announceGameUpdate(env, existing, row).catch(() => {}));
          if (name === "GameRequest" && row.status !== existing.status) {
            ctx.waitUntil(announceRequestStatus(env, row, row.status).catch(() => {}));
          }
          // Keep all active sessions in sync with profile and role changes.
          if (name === "User") {
            const sessionFields = ["name", "display_name", "avatar_url", "discord_username", "discord_name", "discord_avatar_url", "play_languages", "role", "admin", "status"];
            let cursor;
            do {
              const page = await env.SESSIONS.list({ prefix: "session:", cursor, limit: 1000 });
              for (const key of page.keys) {
                const raw = await env.SESSIONS.get(key.name);
                if (!raw) continue;
                try {
                  const session = JSON.parse(raw);
                  if (session.id === id) {
                    for (const field of sessionFields) {
                      if (row[field] !== undefined) session[field] = row[field];
                    }
                    await env.SESSIONS.put(key.name, JSON.stringify(session), { expirationTtl: SESSION_TTL });
                  }
                } catch {
                  // A damaged session record is left as it is.
                }
              }
              cursor = page.list_complete ? undefined : page.cursor;
            } while (cursor);
          }
          return json({ item: row }, 200, headers);
        }
        if (request.method === "DELETE" && id) {
          const existing = await readEntity(env, name, id);
          if (!existing) return json({ error: "Record not found." }, 404, headers);
          if (!entityCanChange(name, existing, user) || (name === "GameRequest" && !user.admin)) return json({ error: "You do not have permission to delete this record." }, user ? 403 : 401, headers);
          await env.SESSIONS.delete(entityKey(name, id));
          await updateEntityIndex(env, name, { remove: [id] });
          await purgePublicEntityCache(ctx, name);
          if (name === "GameRequest") ctx.waitUntil(announceRequestDeleted(env, existing).catch(() => {}));
          return json({ ok: true }, 200, headers);
        }
        return json({ error: "Method not allowed." }, 405, headers);
      }

      if (url.pathname === "/api/vrsrc/check" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        let target;
        try { target = new URL(String(body.baseUri || "")); } catch { return json({ available: false, error: "Enter a valid server URL." }, 400, headers); }
        const host = target.hostname.toLowerCase().replace(/\.$/, "");
        const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
        const privateIp = ipv4 && (() => {
          const [a,b,c,d] = ipv4.slice(1).map(Number);
          if ([a,b,c,d].some((n) => n > 255)) return true;
          return a === 0 || a === 10 || a === 127 || a >= 224 ||
            (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
            (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 0 || b === 168)) ||
            (a === 198 && (b === 18 || b === 19)) || (a === 255 && b === 255 && c === 255 && d === 255);
        })();
        if (target.protocol !== "https:" || target.username || target.password || target.port && target.port !== "443" ||
            !host.includes(".") || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
            host.endsWith(".internal") || host.endsWith(".test") || privateIp || host.startsWith("[")) {
          return json({ available: false, error: "Use a public HTTPS server URL." }, 400, headers);
        }
        target.pathname = target.pathname.replace(/\/+$/, "") + "/meta.7z";
        target.search = "";
        target.hash = "";
        let upstream;
        try {
          upstream = await fetch(target.toString(), {
            method: "GET",
            headers: {
              accept: "application/octet-stream, */*",
              "user-agent": "rclone/v1.66.0",
            },
            redirect: "manual",
            signal: AbortSignal.timeout(15000),
          });
        } catch {
          return json({ available: false, error: "Could not reach that server. Check the URL and try again." }, 502, headers);
        }
        if ([301,302,303,307,308].includes(upstream.status)) {
          const location = upstream.headers.get("location");
          await upstream.body?.cancel();
          if (location) {
            let redirected;
            try { redirected = new URL(location, target); } catch { /* invalid redirect */ }
            if (redirected && redirected.protocol === "https:" && !redirected.username && !redirected.password) {
              try {
                upstream = await fetch(redirected.toString(), {
                  headers: { accept: "application/octet-stream, */*", "user-agent": "rclone/v1.66.0" },
                  redirect: "manual",
                  signal: AbortSignal.timeout(15000),
                });
              } catch {
                return json({ available: false, error: "The metadata server redirected, but its destination could not be reached." }, 502, headers);
              }
            } else {
              return json({ available: false, error: "The metadata server redirected to an invalid or insecure URL." }, 502, headers);
            }
          } else {
            return json({ available: false, error: "The metadata server redirected without providing a destination." }, 502, headers);
          }
        }
        const type = (upstream.headers.get("content-type") || "").toLowerCase();
        const reader = upstream.body?.getReader();
        let firstBytes = new Uint8Array(0);
        if (reader) {
          try {
            const first = await reader.read();
            if (first.value) firstBytes = first.value.slice(0, 6);
          } finally {
            await reader.cancel().catch(() => {});
          }
        }
        const isSevenZip = firstBytes.length >= 6 &&
          firstBytes[0] === 0x37 && firstBytes[1] === 0x7a && firstBytes[2] === 0xbc &&
          firstBytes[3] === 0xaf && firstBytes[4] === 0x27 && firstBytes[5] === 0x1c;
        if (!upstream.ok || !isSevenZip) {
          const status = upstream.status;
          const detail = status === 404
            ? "This server does not expose /meta.7z at that address."
            : status === 401 || status === 403
              ? "The server denied access to /meta.7z. Check that the current vrSrc server configuration is being used."
              : !upstream.ok
                ? "The server returned HTTP " + status + " for /meta.7z."
                : "The server answered, but the response was not a 7z metadata archive (content type: " + (type || "unknown") + ").";
          return json({ available: false, error: detail }, 502, headers);
        }
        return json({ available: true, metadata: "meta.7z" }, 200, headers);
      }

      if (url.pathname === "/api/vrsrc/archive-worker" && request.method === "GET") {
        const asset = await fetch("https://cdn.jsdelivr.net/npm/libarchive.js@2.0.2/dist/worker-bundle.js");
        if (!asset.ok) return new Response("Archive worker unavailable.", { status: 502, headers });
        return new Response(asset.body, { headers: { ...headers, "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=86400" } });
      }
      if (url.pathname === "/api/vrsrc/libarchive.wasm" && request.method === "GET") {
        const asset = await fetch("https://cdn.jsdelivr.net/npm/libarchive.js@2.0.2/dist/libarchive.wasm");
        if (!asset.ok) return new Response("Archive runtime unavailable.", { status: 502, headers });
        return new Response(asset.body, { headers: { ...headers, "content-type": "application/wasm", "cache-control": "public, max-age=86400" } });
      }

      if (url.pathname === "/api/vrsrc/proxy" && request.method === "GET") {
        const base = url.searchParams.get("baseUri") || "";
        const file = url.searchParams.get("file") || "";
        let target;
        try { target = new URL(base); } catch { return json({ error: "Invalid vrSrc server URL." }, 400, headers); }
        const host = target.hostname.toLowerCase().replace(/\.$/, "");
        const ip = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
        const privateIp = ip && (() => {
          const [a,b,c,d] = ip.slice(1).map(Number);
          return [a,b,c,d].some((n) => n > 255) || a === 0 || a === 10 || a === 127 || a >= 224 ||
            (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
            (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 0 || b === 168)) ||
            (a === 198 && (b === 18 || b === 19));
        })();
        if (target.protocol !== "https:" || target.username || target.password || (target.port && target.port !== "443") ||
            !host.includes(".") || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
            host.endsWith(".internal") || host.endsWith(".test") || privateIp || host.startsWith("[")) {
          return json({ error: "Use a public HTTPS vrSrc server." }, 400, headers);
        }
        if (file !== "meta.7z" && !/^[a-f0-9]{32}$/i.test(file)) return json({ error: "Invalid vrSrc file identifier." }, 400, headers);
        target.pathname = target.pathname.replace(/\/+$/, "") + "/" + file;
        target.search = "";
        target.hash = "";
        const requestHeaders = { accept: "application/octet-stream", "user-agent": "rclone/v1.72.1" };
        const range = request.headers.get("range");
        if (range && /^bytes=\d*-\d*$/.test(range)) requestHeaders.range = range;
        let upstream;
        try {
          upstream = await fetch(target.toString(), { headers: requestHeaders, redirect: "manual", signal: AbortSignal.timeout(30000) });
        } catch {
          return json({ error: "Could not reach the vrSrc server." }, 502, headers);
        }
        if ([301,302,303,307,308].includes(upstream.status)) {
          await upstream.body?.cancel();
          return json({ error: "The vrSrc server redirected this file request. Use its final HTTPS URL." }, 502, headers);
        }
        if (!upstream.ok && upstream.status !== 206) {
          await upstream.body?.cancel();
          return json({ error: upstream.status === 404 ? "File not found on the vrSrc server." : "The vrSrc server rejected the file request." }, upstream.status, headers);
        }
        const outHeaders = {
          ...headers,
          "content-type": upstream.headers.get("content-type") || "application/octet-stream",
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
          "accept-ranges": upstream.headers.get("accept-ranges") || "bytes",
        };
        for (const name of ["content-length", "content-range", "last-modified", "etag"]) {
          const value = upstream.headers.get(name);
          if (value) outHeaders[name] = value;
        }
        return new Response(upstream.body, { status: upstream.status, headers: outHeaders });
      }

      if (url.pathname === "/api/store-image" && request.method === "GET") {
        const target = url.searchParams.get("url") || "";
        let parsed;
        try { parsed = new URL(target); } catch { return new Response("Bad url", { status: 400, headers }); }
        const allowedHosts = ["queststoredb.com", "fbcdn.net", "oculuscdn.com", "meta.com"];
        const host = parsed.hostname.toLowerCase();
        if (parsed.protocol !== "https:" || !allowedHosts.some((domain) => host === domain || host.endsWith("." + domain))) {
          return new Response("Not allowed", { status: 400, headers });
        }
        const upstream = await fetch(parsed.toString(), {
          headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36", accept: "image/*" },
        });
        if (!upstream.ok) return new Response("Upstream error", { status: 502, headers });
        const type = upstream.headers.get("content-type") || "";
        if (!type.startsWith("image/")) return new Response("Not an image", { status: 400, headers });
        return new Response(upstream.body, { headers: { ...headers, "content-type": type, "cache-control": "public, max-age=86400, s-maxage=604800" } });
      }

      if (url.pathname === "/api/uploads" && request.method === "POST") {
        const form = await request.formData();
        const file = form.get("file");
        if (!(file instanceof File)) return json({ error: "Choose a file to upload." }, 400, headers);
        if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) return json({ error: "Files must be between 1 byte and 20 MB." }, 413, headers);
        const requestedCategory = String(form.get("category") || "files");
        const allowedCategories = new Set(["avatars", "artwork", "videos", "builds", "obb"]);
        if (!allowedCategories.has(requestedCategory)) return json({ error: "Unsupported upload category." }, 400, headers);
        const auth = await requireUser(request, env, requestedCategory !== "avatars");
        if (auth.error) return auth.error;
        const category = safeName(requestedCategory);
        const filename = Date.now() + "-" + safeName(file.name);
        const path = "uploads/" + category + "/" + filename;
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = "";
        for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        const content = btoa(binary);
        const repo = storageRepo(env);
        const result = await github("/repos/" + repo + "/contents/" + path.split("/").map(encodeURIComponent).join("/"), env, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ message: "Upload " + filename, content, branch: env.GH_STORAGE_BRANCH || "main" }),
        });
        return json({ path, name: file.name, size: file.size, sha: result.content?.sha, url: url.origin + "/api/files/" + path.split("/").map(encodeURIComponent).join("/") }, 201, headers);
      }

      if (url.pathname.startsWith("/api/files/") && request.method === "GET") {
        const encoded = url.pathname.slice("/api/files/".length);
        const path = safePath(encoded.split("/").map((part) => decodeURIComponent(part)).join("/"));
        if (!path || !path.startsWith("uploads/")) return json({ error: "File not found." }, 404, headers);
        const repo = storageRepo(env);
        const rawUrl = "https://raw.githubusercontent.com/" + repo + "/" + (env.GH_STORAGE_BRANCH || "main") + "/" + path.split("/").map(encodeURIComponent).join("/");
        const fileResponse = await fetch(rawUrl, { headers: { authorization: "Bearer " + env.GH_STORAGE_TOKEN, "user-agent": "Quest-Unlocked-Storage" } });
        if (!fileResponse.ok) return json({ error: "File not found." }, fileResponse.status === 404 ? 404 : 502, headers);
        const filename = path.split("/").pop().replace(/["\r\n]/g, "");
        const disposition = /^(avatars|artwork|videos)\//.test(path.slice("uploads/".length)) ? "inline" : "attachment";
        return new Response(fileResponse.body, { status: 200, headers: {
          ...headers,
          "content-type": fileResponse.headers.get("content-type") || "application/octet-stream",
          "content-length": fileResponse.headers.get("content-length") || "",
          "content-disposition": disposition + '; filename="' + filename + '"',
          "cache-control": "public, max-age=300",
          "x-content-type-options": "nosniff",
        }});
      }

      if (url.pathname === "/api/storage/files" && request.method === "GET") {
        const auth = await requireUser(request, env, true);
        if (auth.error) return auth.error;
        const path = safePath(url.searchParams.get("path") || "");
        if (!path) return json({ error: "A valid folder path is required." }, 400, headers);
        const repo = storageRepo(env);
        const data = await github("/repos/" + repo + "/contents/" + path.split("/").map(encodeURIComponent).join("/"), env);
        return json(Array.isArray(data) ? data.map(({ name, path: itemPath, type, size, sha, download_url }) => ({ name, path: itemPath, type, size, sha, download_url })) : data, 200, headers);
      }

      if (url.pathname === "/api/storage/file" && request.method === "PUT") {
        const auth = await requireUser(request, env, true);
        if (auth.error) return auth.error;
        const body = await request.json();
        const path = safePath(body.path);
        if (!path || typeof body.content !== "string" || body.content.length > 500000) return json({ error: "Invalid file path or content (max 500 KB text)." }, 400, headers);
        const repo = storageRepo(env);
        let sha;
        try { sha = (await github("/repos/" + repo + "/contents/" + path.split("/").map(encodeURIComponent).join("/"), env)).sha; } catch { /* new file */ }
        const result = await github("/repos/" + repo + "/contents/" + path.split("/").map(encodeURIComponent).join("/"), env, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ message: "Update " + path, content: btoa(unescape(encodeURIComponent(body.content))), branch: env.GH_STORAGE_BRANCH || "main", ...(sha ? { sha } : {}) }),
        });
        return json({ path, sha: result.content?.sha, url: result.content?.download_url }, 200, headers);
      }

      if (url.pathname === "/api/storage/file" && request.method === "DELETE") {
        const auth = await requireUser(request, env, true);
        if (auth.error) return auth.error;
        const path = safePath(url.searchParams.get("path") || "");
        if (!path) return json({ error: "A valid file path is required." }, 400, headers);
        const repo = storageRepo(env);
        const existing = await github("/repos/" + repo + "/contents/" + path.split("/").map(encodeURIComponent).join("/"), env);
        await github("/repos/" + repo + "/contents/" + path.split("/").map(encodeURIComponent).join("/"), env, {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ message: "Delete " + path, sha: existing.sha, branch: env.GH_STORAGE_BRANCH || "main" }),
        });
        return json({ ok: true }, 200, headers);
      }

      if (url.pathname.startsWith("/api/")) return json({ error: "Not found." }, 404, headers);
      if (env.ASSETS) return env.ASSETS.fetch(request);
      return json({ error: "Not found." }, 404, headers);
    } catch (error) {
      return json({ error: error?.message || "Unexpected API error." }, 500, headers);
    }
  },

  // Once a day: post one website update digest when enough has changed.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      (async () => {
        try {
          await postSiteDigest(env);
        } catch {
          // The next daily run tries again.
        }
      })()
    );
  },
};
