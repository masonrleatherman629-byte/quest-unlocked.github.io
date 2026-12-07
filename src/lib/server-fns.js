const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import {
  announceBatch,
  announceGameUpdate,
  announceNewGame,
  announceNewRequest,
  announceRequestStatus,
  checkDigest,
} from "@/lib/discord.server";
import { readVersionTable } from "@/lib/version-table.server";
import { ensurePublisherLogo } from "@/lib/studio-logo.server";
import { normalizeMirrorUrl } from "@/lib/mirror-links";

// One row of a game's build history. Fields are nullish (not just optional)
// because the admin form sends null for empty inputs, and plain optional() rejects null.
const VersionRow = z.object({
  version_name: z.string().min(1).max(40),
  version_code: z.string().max(20).nullish(),
  size_label: z.string().max(40).nullish(),
  release_date: z.string().max(20).nullish(),
  status: z.enum(["Released", "In Archive", "Outdated"]).nullish(),
  source: z.enum(["Upload", "Manual", "Store"]).nullish(),
});

const GameFields = z.object({
  title: z.string().min(1).max(120),
  developer: z.string().max(120).nullish(),
  publisher_id: z.string().max(60).nullish(),
  version: z.string().max(40).nullish(),
  release_date: z.string().max(20).nullish(),
  category: z.enum(["Games", "Apps", "Experiences", "Demos"]).nullish(),
  genres: z.array(z.string().max(40)).max(12).nullish(),
  status: z.enum(["Ready", "Not in library", "Draft", "Archived"]).nullish(),
  description: z.string().max(8000).nullish(),
  image_url: z.string().max(2000).nullish(),
  screenshots: z.array(z.string().max(2000)).max(12).nullish(),
  video_urls: z.array(z.string().max(2000)).max(6).nullish(),
  file_name: z.string().max(200).nullish(),
  size_label: z.string().max(40).nullish(),
  download_url: z.string().max(2000).nullish(),
  mirrors: z
    .array(
      z.object({
        label: z.string().max(40).nullish(),
        // A host's direct link is stored as its public page link, which is the
        // one that works for visitors.
        url: z.string().min(4).max(2000).transform(normalizeMirrorUrl),
      })
    )
    .max(10)
    .nullish(),
  obb_url: z.string().max(2000).nullish(),
  obb_file_name: z.string().max(200).nullish(),
  upload_status: z.enum(["None", "Uploading", "Ready", "Failed"]).nullish(),
  versions: z.array(VersionRow).max(200).nullish(),
  headsets: z.array(z.string().max(40)).max(10).nullish(),
  languages: z.array(z.string().max(40)).max(20).nullish(),
  player_modes: z
    .array(z.enum(["Seated", "Standing", "Room scale", "Mixed reality", "Hand tracking"]))
    .max(5)
    .nullish(),
  players: z.enum(["Single player", "Multiplayer", "Both"]).nullish(),
  rating: z.number().min(0).max(5).nullish(),
  rating_count: z.number().min(0).nullish(),
  rating_source: z.string().max(80).nullish(),
  store_status: z.enum(["Published", "Coming soon", "Not on store"]).nullish(),
  store_url: z.string().max(2000).nullish(),
  price: z.string().max(20).nullish(),
  offline_play: z.boolean().nullish(),
  includes_dlc: z.boolean().nullish(),
  content_rating: z.string().max(60).nullish(),
});

// The public catalogue: every game the library shows, newest first.
export const listGames = createServerFn({ method: "GET" }).handler(async ({ context }) => {
  const page = await context
    .getBase44()
    .entities.Game.list({ sort: "-created_date", limit: 200 });
  return page.items;
});

export const getGame = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(({ data, context }) =>
    context
      .getBase44()
      .entities.Game.get(data.id)
      .catch((error) => {
        if (error?.status === 404) return null;
        throw error;
      })
  );

// Which library edits are worth a line in the build log, and how they read.
const LOGGED_FIELDS = {
  title: "title",
  developer: "developer",
  version: "version",
  release_date: "release date",
  category: "category",
  genres: "genres",
  status: "status",
  description: "description",
  image_url: "cover art",
  screenshots: "screenshots",
  video_urls: "videos",
  file_name: "build file",
  download_url: "download link",
  size_label: "build size",
  headsets: "headsets",
  languages: "languages",
  player_modes: "play modes",
  players: "player count",
};

const comparable = (value) => (Array.isArray(value) ? value.join(" · ") : (value ?? ""));

// The build log is a side effect: a failed entry never blocks saving a game.
const logUpdate = async (base44, update) => {
  try {
    await db.asServiceRole.entities.Update.create(update);
  } catch {
    /* the library save stands even if the feed cannot record it */
  }
};

// The build history keeps one row per version: a new upload becomes the
// released build and whatever was released before it turns outdated.
const versionRow = (game, source = "Upload") => ({
  version_name: (game.version || "").trim(),
  size_label: game.size_label || "",
  release_date: game.release_date || new Date().toISOString().slice(0, 10),
  status: "Released",
  source,
});

const logVersion = (versions, entry) => {
  if (!entry.version_name) return versions || [];
  const kept = (versions || []).filter((row) => row.version_name !== entry.version_name);
  const marked = kept.map((row) => (row.status === "Released" ? { ...row, status: "Outdated" } : row));
  return [entry, ...marked].slice(0, 100);
};

// Every build belongs to the studio that made it. The publisher is looked up by
// developer name and created the first time a new studio shows up in the library.
const normalizedName = (value) => (value || "").trim().toLowerCase();

const resolvePublisherId = async (base44, developer) => {
  const name = (developer || "").trim();
  if (!name) return "";
  // Studios are library-owned records, so a member adding a game can still
  // attach it to a new studio name.
  const publishers = db.asServiceRole.entities.Publisher;
  const page = await publishers.list({ sort: "name", limit: 200 });
  const match = page.items.find((publisher) => normalizedName(publisher.name) === normalizedName(name));
  // Whichever studio a new game belongs to ends up with its logo filled in.
  if (match) {
    await ensurePublisherLogo(base44, match).catch(() => null);
    return match.id;
  }
  const created = await publishers.create({ name });
  await ensurePublisherLogo(base44, created).catch(() => null);
  return created.id;
};

// One game, one page: titles are compared without case or punctuation so a
// repost under a slightly different spelling still finds the existing entry.
const titleKey = (value) => (value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

const findLibraryGame = async (base44, title) => {
  const key = titleKey(title);
  if (!key) return null;
  const page = await db.entities.Game.list({ sort: "-created_date", limit: 200 });
  return page.items.find((game) => titleKey(game.title) === key) ?? null;
};

// The name and picture the community knows someone by: their linked Discord
// account first, then the profile they set up, then their email.
export const callerIdentity = async (base44, user) => {
  const record = await db.asServiceRole.entities.User.get(user.id).catch(() => null);
  return {
    name:
      record?.display_name ||
      record?.discord_name ||
      record?.full_name ||
      user.full_name ||
      user.email,
    avatar_url: record?.avatar_url || record?.discord_avatar_url || "",
  };
};

// Quest Store DB is the source of truth for store facts: read the listing, never guess.
const readStoreFacts = async (title) => {
  try {
    const slug = findQsdbSlug(await loadQsdbCatalogue(), title);
    return slug ? await readQsdbListing(slug) : null;
  } catch {
    return null;
  }
};

// A repost only overwrites what it actually carries: empty fields keep the
// page's existing values, and new shots are added to the gallery.
const repostPatch = (incoming, existing) => {
  const patch = {};
  for (const [key, value] of Object.entries(incoming)) {
    if (value === undefined || value === null) continue;
    if (typeof value === "string" && !value.trim()) continue;
    if (Array.isArray(value) && !value.length) continue;
    patch[key] = value;
  }
  for (const key of ["screenshots", "video_urls"]) {
    const merged = [...(existing[key] || []), ...(patch[key] || [])];
    if (merged.length) patch[key] = [...new Set(merged)].slice(0, 12);
  }
  return patch;
};

export const createGame = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(GameFields.extend({ quiet: z.boolean().optional() }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    // A run of games added together is announced once at the end, not per game.
    const quiet = data.quiet === true;
    delete data.quiet;
    const existing = await findLibraryGame(base44, data.title);

    // Posting the same game again is a new build for that page, not a second entry.
    if (existing) {
      const author = await callerIdentity(base44, context.user);
      const patch = {
        ...repostPatch(data, existing),
        author_name: author.name,
        author_avatar_url: author.avatar_url,
      };
      if (!patch.publisher_id && patch.developer) {
        patch.publisher_id = await resolvePublisherId(base44, patch.developer);
      }
      // A repost that carries a version is a new row in the build history.
      if (!patch.versions?.length && patch.version) {
        patch.versions = logVersion(existing.versions, versionRow({ ...existing, ...patch }));
      }
      const store = await readStoreFacts(existing.title);
      if (store) {
        patch.store_status = store.store_status || existing.store_status;
        if (typeof store.rating === "number") patch.rating = store.rating;
        if (typeof store.rating_count === "number") patch.rating_count = store.rating_count;
        if (store.store_url) patch.store_url = store.store_url;
        // A player count picked by hand on the build always wins over the store.
        if (store.players && !patch.players) patch.players = store.players;
        patch.rating_source = store.source;
      }
      const game = await db.entities.Game.update(existing.id, patch);
      const changed = Object.keys(LOGGED_FIELDS).filter(
        (key) => key in patch && comparable(patch[key]) !== comparable(existing[key])
      );
      await logUpdate(base44, {
        title: `${game.title} updated to ${game.version ? `build ${game.version}` : "a new build"}`,
        body: [
          "The same game was posted again, so this page was updated instead of duplicated.",
          changed.length ? `Changed ${changed.map((key) => LOGGED_FIELDS[key]).join(", ")}.` : "",
          store ? "Store facts re-checked on Quest Store DB." : "",
        ]
          .filter(Boolean)
          .join(" "),
        kind: "Patch",
      });
      await announceGameUpdate(
        base44,
        game,
        changed.length ? changed.map((key) => LOGGED_FIELDS[key]) : ["build"]
      );
      await checkDigest(base44);
      return { game, merged: true };
    }

    const publisher_id = data.publisher_id || (await resolvePublisherId(base44, data.developer));
    const author = await callerIdentity(base44, context.user);
    const game = await db.entities.Game.create({
      ...data,
      publisher_id,
      versions: data.versions?.length ? data.versions : logVersion([], versionRow(data)),
      author_name: author.name,
      author_avatar_url: author.avatar_url,
    });
    await logUpdate(base44, {
      title: `${game.title} added to the library`,
      body: [game.developer, game.category || "Games", game.version && `build ${game.version}`]
        .filter(Boolean)
        .join(" · "),
      kind: "Release",
    });
    if (!quiet) await announceNewGame(base44, game);
    await checkDigest(base44);
    return { game, merged: false };
  });

// Updates exactly one record, addressed by its own id.
export const updateGame = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(GameFields.partial().extend({ id: z.string().min(1) }))
  .handler(async ({ data: { id, ...patch }, context }) => {
    const base44 = context.getBase44();
    const before = await db.entities.Game.get(id).catch(() => null);
    const changes = { ...patch };
    // A new developer name re-points the build at that studio, unless one was picked by hand.
    if (
      !changes.publisher_id &&
      changes.developer !== undefined &&
      comparable(changes.developer) !== comparable(before?.developer)
    ) {
      changes.publisher_id = await resolvePublisherId(base44, changes.developer);
    }
    // A new version number is a new row, unless the editor sent the history itself.
    if (
      !changes.versions?.length &&
      changes.version &&
      comparable(changes.version) !== comparable(before?.version)
    ) {
      changes.versions = logVersion(before?.versions, versionRow({ ...before, ...changes }));
    }
    const game = await db.entities.Game.update(id, changes);
    const changed = Object.keys(LOGGED_FIELDS).filter(
      (key) => key in changes && comparable(changes[key]) !== comparable(before?.[key])
    );
    if (changed.length) {
      await logUpdate(base44, {
        title: `${game.title} updated`,
        body: `Changed ${changed.map((key) => LOGGED_FIELDS[key]).join(", ")}.`,
        kind: "Patch",
      });
      await announceGameUpdate(base44, game, changed.map((key) => LOGGED_FIELDS[key]));
      await checkDigest(base44);
    }
    return game;
  });

export const deleteGame = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1) }))
  .handler(({ data, context }) => context.getBase44().entities.Game.delete(data.id));

/* Profile */

// Writes only the caller's own record: the id comes from the session, never the request.
// The account's full_name is platform-owned and cannot be changed, so the name
// the community sees is kept in display_name.
export const updateProfile = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      display_name: z.string().min(1).max(80),
      avatar_url: z.string().max(2000).optional(),
    })
  )
  .handler(({ data, context }) =>
    context.getBase44().asServiceRole.entities.User.update(context.user.id, {
      display_name: data.display_name,
      avatar_url: data.avatar_url || "",
    })
  );

/* Discord */

// The Discord connector is per app user: each member authorizes their own
// account, so this reads the caller's own connection and never anyone else's.
const DISCORD_CONNECTOR_ID = "6b01925a0f42c3fb0f09d759";

export const getMyDiscord = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const connection = await context
      .getBase44()
      .asServiceRole.connectors.getCurrentAppUserConnection(DISCORD_CONNECTOR_ID)
      .catch((error) => {
        if (error?.status === 404) return null;
        throw error;
      });
    if (!connection) return { connected: false, discord: null };

    const response = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${connection.accessToken}` },
    });
    if (!response.ok) throw new Error(`Discord ${response.status}`);
    const profile = await response.json();
    const discord = {
      id: profile.id,
      username: profile.username,
      name: profile.global_name || profile.username,
      avatar_url: profile.avatar
        ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png?size=128`
        : "",
    };

    // Kept on the user record so comments, requests and uploads can show the
    // same Discord name and picture.
    await context
      .getBase44()
      .asServiceRole.entities.User.update(context.user.id, {
        discord_username: discord.username,
        discord_name: discord.name,
        discord_avatar_url: discord.avatar_url,
      })
      .catch(() => null);

    return { connected: true, discord };
  });

/* Updates feed */

export const listUpdates = createServerFn({ method: "GET" }).handler(async ({ context }) => {
  const page = await context.getBase44().entities.Update.list({ sort: "-created_date", limit: 50 });
  return page.items;
});

export const createUpdate = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      title: z.string().min(1).max(140),
      body: z.string().min(1).max(4000),
      kind: z.enum(["Release", "Patch", "Note"]),
    })
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const entry = await db.entities.Update.create(data);
    await checkDigest(base44);
    return entry;
  });

export const deleteUpdate = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1) }))
  .handler(({ data, context }) => context.getBase44().entities.Update.delete(data.id));

/* Favorites */

export const listFavorites = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const page = await context
      .getBase44()
      .entities.Favorite.filter({ created_by_id: context.user.id }, { sort: "-created_date", limit: 100 });
    return page.items;
  });

export const checkFavorite = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ game_id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const page = await context
      .getBase44()
      .entities.Favorite.filter({ game_id: data.game_id, created_by_id: context.user.id }, { limit: 1 });
    return page.items[0] ?? null;
  });

export const toggleFavorite = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      game_id: z.string().min(1),
      game_title: z.string().max(140).optional(),
      favorite_id: z.string().nullable().optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const favorites = context.getBase44().entities.Favorite;
    if (data.favorite_id) {
      await favorites.delete(data.favorite_id);
      return { favorited: false, id: null };
    }
    const record = await favorites.create({ game_id: data.game_id, game_title: data.game_title });
    return { favorited: true, id: record.id };
  });

/* Quest Store lookup (admin only) */

// Quest Store DB (queststoredb.com) publishes a sitemap of every Meta Store app
// and a schema.org listing per app, so store facts are read, not guessed.
const QSDB_ORIGIN = "https://queststoredb.com";
const QSDB_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const normalizeTitle = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

let qsdbCatalogue = { at: 0, slugs: null };

const loadQsdbCatalogue = async () => {
  if (qsdbCatalogue.slugs && Date.now() - qsdbCatalogue.at < 10 * 60 * 1000) return qsdbCatalogue.slugs;
  const response = await fetch(`${QSDB_ORIGIN}/sitemap.xml`, { headers: { "user-agent": QSDB_UA } });
  if (!response.ok) throw new Error("The Quest Store DB catalogue could not be read.");
  const xml = await response.text();
  const slugs = new Map();
  for (const match of xml.matchAll(/<loc>https:\/\/queststoredb\.com\/(?:game|app)\/([^<]+)<\/loc>/g)) {
    const slug = match[1].replace(/\/$/, "");
    slugs.set(normalizeTitle(slug.replace(/-\d+$/, "")), slug);
  }
  qsdbCatalogue = { at: Date.now(), slugs };
  return slugs;
};

const findQsdbSlug = (slugs, title) => {
  const key = normalizeTitle(title);
  if (key.length < 3) return null;
  if (slugs.has(key)) return slugs.get(key);
  if (key.length < 6) return null;
  let best = null;
  for (const [slugKey, slug] of slugs) {
    if (slugKey.startsWith(key) || key.startsWith(slugKey)) {
      if (!best || slugKey.length > best.slugKey.length) best = { slugKey, slug };
    }
  }
  return best?.slug ?? null;
};

const readQsdbListingRaw = async (slug) => {
  const response = await fetch(`${QSDB_ORIGIN}/game/${slug}/`, { headers: { "user-agent": QSDB_UA } });
  if (!response.ok) return null;
  const html = await response.text();
  const raw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  if (!raw) return null;
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return null;
  }
  const listing = payload["@graph"]?.[0] ?? payload;
  return listing?.name ? listing : null;
};

const listingModes = (listing) =>
  (Array.isArray(listing.playMode) ? listing.playMode : [listing.playMode])
    .filter(Boolean)
    .map(String);

// The trailer is the carousel video (the one with controls and a poster); the
// short autoplay clips beside it are previews, so they are never picked.
const readQsdbTrailer = (html) => {
  const candidates = [
    /<video[^>]*data-carousel-video[^>]*\ssrc="([^"]+)"/i,
    /<video(?![^>]*\bautoplay\b)[^>]*\ssrc="([^"]+\.mp4[^"]*)"/i,
    /<meta[^>]+property="og:video(?::url)?"[^>]+content="([^"]+)"/i,
    /<video[^>]*\ssrc="([^"]+\.mp4[^"]*)"/i,
  ];
  for (const pattern of candidates) {
    const match = html.match(pattern)?.[1];
    if (match) return match.replace(/&amp;/g, "&");
  }
  return "";
};

// The listing page itself carries the full-size gallery and the trailer, which
// the structured data alone leaves out.
const readQsdbGallery = async (slug) => {
  const response = await fetch(`${QSDB_ORIGIN}/game/${slug}/`, { headers: { "user-agent": QSDB_UA } });
  if (!response.ok) return { screenshots: [], video_urls: [] };
  const html = await response.text();
  const shots = new Map();
  for (const match of html.matchAll(/\/media\/([^"'\s]*?_screenshots_(\d+)\.(?:webp|jpg|jpeg|png))/g)) {
    const index = Number(match[2]);
    const small = match[1].includes("_small_screenshots_");
    // The page lists small copies too; the full-size file is the one worth keeping.
    if (!shots.has(index) || (shots.get(index).small && !small)) {
      shots.set(index, { url: `${QSDB_ORIGIN}/media/${match[1]}`, small });
    }
  }
  return {
    screenshots: [...shots.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, shot]) => shot.url)
      .slice(0, 8),
    video_urls: [readQsdbTrailer(html)].filter(Boolean),
  };
};

// Everything one listing carries, for the paste-a-link fill.
const readQsdbDetails = async (slug) => {
  const [listing, gallery] = await Promise.all([readQsdbListingRaw(slug), readQsdbGallery(slug)]);
  if (!listing) return null;
  const offers = Array.isArray(listing.offers) ? listing.offers : listing.offers ? [listing.offers] : [];
  const inStock = offers.some((offer) => String(offer.availability || "").endsWith("InStock"));
  const modes = listingModes(listing);
  const single = modes.some((mode) => /SinglePlayer/i.test(mode));
  const multi = modes.some((mode) => /MultiPlayer/i.test(mode));
  const images = (Array.isArray(listing.image) ? listing.image : [listing.image])
    .filter((value) => typeof value === "string" && value)
    .slice(0, 7);
  const genres = (Array.isArray(listing.genre) ? listing.genre : [listing.genre])
    .filter((value) => typeof value === "string" && value)
    .slice(0, 8);
  return {
    source: "Quest Store DB",
    title: listing.name,
    developer: listing.creator?.name || listing.author?.name || listing.publisher?.name || "",
    description: typeof listing.description === "string" ? listing.description.trim() : "",
    release_date: typeof listing.datePublished === "string" ? listing.datePublished.slice(0, 10) : "",
    genres,
    store_status: inStock ? "Published" : offers.length ? "Coming soon" : "Not on store",
    store_url: offers[0]?.url || "",
    rating:
      typeof listing.aggregateRating?.ratingValue === "number" ? listing.aggregateRating.ratingValue : null,
    rating_count:
      typeof listing.aggregateRating?.ratingCount === "number" ? listing.aggregateRating.ratingCount : null,
    players: single && multi ? "Both" : multi ? "Multiplayer" : single ? "Single player" : "",
    image_url: images[0] || "",
    screenshots: gallery.screenshots.length ? gallery.screenshots : images.slice(1),
    video_urls: gallery.video_urls,
  };
};

// The store's image host refuses to serve pictures to other sites, so every
// picture is copied into the app's own storage before it is saved. When that
// copy cannot be made, the picture is served through the app's own image route
// instead, so the cover and gallery never come out blank.
const storeImageRoute = (url) => `/api/store-image?url=${encodeURIComponent(url)}`;

const mirrorStoreImage = async (base44, url) => {
  if (!url || !/^https?:\/\//i.test(url) || url.includes("/files/mp/public/")) return url;
  try {
    const response = await fetch(url, { headers: { "user-agent": QSDB_UA } });
    if (!response.ok) return storeImageRoute(url);
    const file = new File([await response.arrayBuffer()], url.split("/").pop()?.split("?")[0] || "art.webp", {
      type: response.headers.get("content-type") || "image/webp",
    });
    const { file_url } = await db.asServiceRole.integrations.Core.UploadPublicFile({ file });
    return file_url;
  } catch {
    return storeImageRoute(url);
  }
};

const mirrorStoreImages = async (base44, details) => ({
  ...details,
  image_url: await mirrorStoreImage(base44, details.image_url),
  screenshots: await Promise.all((details.screenshots || []).map((url) => mirrorStoreImage(base44, url))),
});

const readQsdbListing = async (slug) => {
  const listing = await readQsdbListingRaw(slug);
  if (!listing) return null;
  const offers = Array.isArray(listing.offers) ? listing.offers : listing.offers ? [listing.offers] : [];
  const inStock = offers.some((offer) => String(offer.availability || "").endsWith("InStock"));
  const modes = (Array.isArray(listing.playMode) ? listing.playMode : [listing.playMode]).filter(Boolean).map(String);
  const single = modes.some((mode) => /SinglePlayer/i.test(mode));
  const multi = modes.some((mode) => /MultiPlayer/i.test(mode));
  const rating = listing.aggregateRating?.ratingValue;
  const ratingCount = listing.aggregateRating?.ratingCount;
  return {
    source: "Quest Store DB",
    store_status: inStock ? "Published" : offers.length ? "Coming soon" : "Not on store",
    rating: typeof rating === "number" ? rating : null,
    rating_count: typeof ratingCount === "number" ? ratingCount : null,
    store_url: offers[0]?.url || null,
    players: single && multi ? "Both" : multi ? "Multiplayer" : single ? "Single player" : "",
    player_modes: [],
  };
};

export const lookupQuestStore = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      title: z.string().min(1).max(120),
      developer: z.string().max(120).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    if (context.user.role !== "admin") {
      throw Object.assign(new Error("Forbidden"), { status: 403 });
    }
    try {
      const slugs = await loadQsdbCatalogue();
      const slug = findQsdbSlug(slugs, data.title);
      if (slug) {
        const listing = await readQsdbListing(slug);
        if (listing) return listing;
      }
    } catch {
      /* fall through to the web lookup below */
    }
    const result = await context
      .getBase44()
      .asServiceRole.integrations.Core.InvokeLLM({
        model: "gemini_3_flash",
        add_context_from_internet: true,
        prompt: `Find the Meta Horizon Store (formerly Meta Quest Store) listing for the VR game "${data.title}"${
          data.developer ? ` by ${data.developer}` : ""
        }. Search the web for the store page and its player information. Then return: whether it is published on the store yet, its average user rating out of 5 and how many ratings that is based on, the store page URL, which play styles it supports (Seated, Standing, Room scale) and whether it is single player, multiplayer or both. If you cannot find a listing, return store_status "Not on store" and null for the rest. Never guess numbers: only report a rating you actually saw.`,
        response_json_schema: {
          type: "object",
          properties: {
            store_status: { type: "string", enum: ["Published", "Coming soon", "Not on store"] },
            rating: { type: ["number", "null"] },
            rating_count: { type: ["number", "null"] },
            store_url: { type: ["string", "null"] },
            player_modes: {
              type: "array",
              items: { type: "string", enum: ["Seated", "Standing", "Room scale"] },
            },
            players: { type: "string", enum: ["Single player", "Multiplayer", "Both", ""] },
          },
          required: ["store_status"],
        },
      });
    return result;
  });

// Pasting a store link fills the whole form: the listing is read from the
// catalogue first, and the web is asked only when the catalogue has nothing.
// Both shapes are accepted: …/experiences/<slug>-<id>/ and …/experiences/<id>/.
const storeSlugFromUrl = (value) => {
  try {
    const { pathname } = new URL(value.trim());
    const parts = pathname
      .split("/")
      .filter(Boolean)
      .map((part) => part.replace(/\.html?$/, ""));
    let last = parts.pop() || "";
    if (/^\d+$/.test(last)) {
      const id = last;
      const slug = (parts.pop() || "").replace(/-\d+$/, "");
      return slug || id;
    }
    return last.replace(/-\d+$/, "");
  } catch {
    return "";
  }
};

export const lookupStoreLink = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ url: z.string().min(5).max(2000) }))
  .handler(async ({ data, context }) => {
    const slug = storeSlugFromUrl(data.url);
    if (slug.length >= 3) {
      try {
        const slugs = await loadQsdbCatalogue();
        const match =
          findQsdbSlug(slugs, slug) ||
          [...slugs.entries()].find(([, value]) => value.endsWith(`-${slug}`))?.[1] ||
          null;
        const details = match ? await readQsdbDetails(match) : null;
        if (details) return mirrorStoreImages(context.getBase44(), details);
      } catch {
        /* fall through to the web lookup below */
      }
    }
    const found = await context
      .getBase44()
      .asServiceRole.integrations.Core.InvokeLLM({
        model: "gemini_3_flash",
        add_context_from_internet: true,
        prompt: `Read this Meta Horizon Store (Meta Quest Store) listing: ${data.url}

Return the game's details exactly as the page shows them: title, developer or studio, the full description, release date as YYYY-MM-DD, genres, the languages the game can be played in, whether it is single player, multiplayer or both, its average user rating out of 5 with the number of ratings it is based on, whether it is published on the store, the store page URL, the cover art image URL, up to six screenshot image URLs, and the direct .mp4 URL of the listing's main gameplay trailer (not the short preview clips). Leave a field empty when the page does not show it. Never invent numbers, image links or video links.`,
        response_json_schema: {
          type: "object",
          properties: {
            title: { type: "string" },
            developer: { type: "string" },
            description: { type: "string" },
            release_date: { type: "string" },
            genres: { type: "array", items: { type: "string" } },
            languages: { type: "array", items: { type: "string" } },
            players: { type: "string", enum: ["Single player", "Multiplayer", "Both", ""] },
            rating: { type: ["number", "null"] },
            rating_count: { type: ["number", "null"] },
            store_status: { type: "string", enum: ["Published", "Coming soon", "Not on store"] },
            store_url: { type: "string" },
            image_url: { type: "string" },
            screenshots: { type: "array", items: { type: "string" } },
            video_urls: { type: "array", items: { type: "string" } },
          },
          required: ["title"],
        },
      });
    return mirrorStoreImages(context.getBase44(), found);
  });

/* Requests */

export const createGameRequest = createServerFn({ method: "POST" })
  .validator(
    z.object({
      kind: z.enum(["Game", "Suggestion"]),
      title: z.string().min(1).max(140),
      details: z.string().min(1).max(2000),
      contact: z.string().max(200).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    // Whoever filed it is shown by name and picture in the thread.
    const author = context.user
      ? await callerIdentity(base44, context.user)
      : { name: (data.contact || "").trim(), avatar_url: "" };
    const request = await db.entities.GameRequest.create({
      ...data,
      status: "New",
      requester_name: author.name,
      requester_avatar_url: author.avatar_url,
    });
    await announceNewRequest(base44, request).catch(() => null);
    return request;
  });

// A member's own submissions, so they can follow the conversation about them.
export const listMyGameRequests = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const page = await context
      .getBase44()
      .entities.GameRequest.filter({ created_by_id: context.user.id }, { sort: "-created_date", limit: 50 });
    return page.items;
  });

// Adds one message to a request. Only the person who filed it or an admin may reply.
export const replyToGameRequest = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      id: z.string().min(1),
      body: z.string().min(1).max(2000),
    })
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const request = await db.asServiceRole.entities.GameRequest.get(data.id).catch(() => null);
    if (!request) throw Object.assign(new Error("Not found"), { status: 404 });
    const isAdmin = context.user.role === "admin";
    if (!isAdmin && request.created_by_id !== context.user.id) {
      throw Object.assign(new Error("Forbidden"), { status: 403 });
    }
    const author = await callerIdentity(base44, context.user);
    return db.asServiceRole.entities.GameRequest.update(data.id, {
      messages: [
        ...(request.messages || []),
        {
          body: data.body.trim(),
          author_name: author.name,
          author_avatar_url: author.avatar_url,
          author_role: isAdmin ? "admin" : "user",
          sent_at: new Date().toISOString(),
        },
      ],
    });
  });

export const listGameRequests = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    if (context.user.role !== "admin") return [];
    const page = await context
      .getBase44()
      .entities.GameRequest.list({ sort: "-created_date", limit: 100 });
    return page.items;
  });

export const setGameRequestStatus = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      id: z.string().min(1),
      status: z.enum(["New", "Planned", "Shipped", "Declined"]),
    })
  )
  .handler(async ({ data: { id, status }, context }) => {
    const base44 = context.getBase44();
    const request = await db.asServiceRole.entities.GameRequest.get(id).catch(() => null);
    const updated = await db.entities.GameRequest.update(id, { status });
    // Declined → #refused-requests, Shipped → #approved-requests. No ping.
    const kind = status === "Declined" ? "refused" : status === "Shipped" ? "approved" : null;
    if (kind) await announceRequestStatus(base44, { kind, request: request || updated });
    return updated;
  });

export const deleteGameRequest = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    if (context.user.role !== "admin") {
      throw Object.assign(new Error("Forbidden"), { status: 403 });
    }
    const base44 = context.getBase44();
    const request = await db.asServiceRole.entities.GameRequest.get(data.id).catch(() => null);
    // The deleted-requests channel hears about it, without a ping.
    await announceRequestStatus(base44, { kind: "deleted", request });
    return db.entities.GameRequest.delete(data.id);
  });

/* Comments */

export const listComments = createServerFn({ method: "GET" })
  .validator(z.object({ game_id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const page = await context
      .getBase44()
      .entities.Comment.filter({ game_id: data.game_id }, { sort: "-created_date", limit: 100 });
    return page.items;
  });

export const createComment = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      game_id: z.string().min(1),
      game_title: z.string().max(140).optional(),
      body: z.string().min(1).max(2000),
    })
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const author = await callerIdentity(base44, context.user);
    return db.entities.Comment.create({
      ...data,
      author_name: author.name,
      author_avatar_url: author.avatar_url,
    });
  });

export const deleteComment = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1) }))
  .handler(({ data, context }) => context.getBase44().entities.Comment.delete(data.id));

/* Publishers */

export const listPublishers = createServerFn({ method: "GET" }).handler(async ({ context }) => {
  const page = await context.getBase44().entities.Publisher.list({ sort: "name", limit: 200 });
  return page.items;
});

export const getPublisher = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(({ data, context }) =>
    context
      .getBase44()
      .entities.Publisher.get(data.id)
      .catch((error) => {
        if (error?.status === 404) return null;
        throw error;
      })
  );

// A publisher's page shows every build that belongs to it, including older builds
// that only carried the studio name as their developer.
export const listPublisherGames = createServerFn({ method: "GET" })
  .validator(z.object({ publisher_id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const publisher = await db.entities.Publisher.get(data.publisher_id).catch(() => null);
    if (!publisher) return [];
    const [linked, named] = await Promise.all([
      db.entities.Game.filter({ publisher_id: publisher.id }, { sort: "-created_date", limit: 200 }),
      publisher.name
        ? db.entities.Game.filter({ developer: publisher.name }, { sort: "-created_date", limit: 200 })
        : Promise.resolve({ items: [] }),
    ]);
    const seen = new Set();
    return [...linked.items, ...named.items].filter((game) => {
      if (seen.has(game.id)) return false;
      seen.add(game.id);
      return true;
    });
  });

const PublisherFields = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(2000).optional(),
  logo_url: z.string().max(2000).optional(),
  website_url: z.string().max(2000).optional(),
  discord_url: z.string().max(2000).optional(),
});

const requireAdmin = (context) => {
  if (context.user?.role !== "admin") {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }
};

export const createPublisher = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(PublisherFields)
  .handler(async ({ data, context }) => {
    requireAdmin(context);
    const base44 = context.getBase44();
    const publisher = await db.entities.Publisher.create(data);
    // A studio added by hand gets its site logo too, unless one was uploaded.
    const withLogo = await ensurePublisherLogo(base44, publisher).catch(() => publisher);
    await checkDigest(base44);
    return withLogo;
  });

export const updatePublisher = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(PublisherFields.partial().extend({ id: z.string().min(1) }))
  .handler(async ({ data: { id, ...patch }, context }) => {
    requireAdmin(context);
    const base44 = context.getBase44();
    const publisher = await db.entities.Publisher.update(id, patch);
    await checkDigest(base44);
    return publisher;
  });

/* Moon Launcher builds */

const LauncherBuildFields = z.object({
  platform: z.enum(["Meta Quest", "Windows", "Linux", "macOS"]),
  version: z.string().max(40).optional(),
  file_name: z.string().max(200).optional(),
  size_label: z.string().max(40).optional(),
  download_url: z.string().max(2000).optional(),
  notes: z.string().max(500).optional(),
  status: z.enum(["Available", "Coming soon"]).optional(),
});

export const listLauncherBuilds = createServerFn({ method: "GET" }).handler(async ({ context }) => {
  const page = await context.getBase44().entities.LauncherBuild.list({ sort: "platform", limit: 20 });
  return page.items;
});

// One record per platform: saving replaces that platform's build in place.
export const saveLauncherBuild = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(LauncherBuildFields.extend({ id: z.string().optional() }))
  .handler(async ({ data, context }) => {
    requireAdmin(context);
    const base44 = context.getBase44();
    const { id, ...fields } = data;
    const page = await db.entities.LauncherBuild.filter({ platform: data.platform }, { limit: 1 });
    const existingId = id || page.items[0]?.id;
    if (existingId) return db.entities.LauncherBuild.update(existingId, fields);
    return db.entities.LauncherBuild.create(fields);
  });

export const deleteLauncherBuild = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1) }))
  .handler(({ data, context }) => {
    requireAdmin(context);
    return context.getBase44().entities.LauncherBuild.delete(data.id);
  });

// Removing a publisher detaches its games instead of leaving dead links behind.
export const deletePublisher = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    requireAdmin(context);
    const base44 = context.getBase44();
    await db.asServiceRole.entities.Game.updateMany(
      { publisher_id: data.id },
      { $set: { publisher_id: "" } }
    );
    return db.entities.Publisher.delete(data.id);
  });

/* Working-status votes */

const VOTE_KEYS = [
  ["Game", "Working"],
  ["Game", "Not Working"],
  ["Multiplayer", "Working"],
  ["Multiplayer", "Not Working"],
];

// How the community reports the build right now, per question and answer. One
// read covers every counter, so a game page stays well inside the read limit.
export const listGameVotes = createServerFn({ method: "GET" })
  .validator(z.object({ game_id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const page = await context
      .getBase44()
      .entities.GameVote.filter({ game_id: data.game_id }, { limit: 500 });
    const totals = Object.fromEntries(VOTE_KEYS.map(([kind, status]) => [`${kind}:${status}`, 0]));
    for (const vote of page.items) {
      const key = `${vote.kind}:${vote.status}`;
      if (key in totals) totals[key] += 1;
    }
    return totals;
  });

// The caller's own answers, so the buttons can show what they picked.
export const listMyVotes = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ game_id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const page = await context
      .getBase44()
      .entities.GameVote.filter(
        { game_id: data.game_id, created_by_id: context.user.id },
        { limit: 10 }
      );
    return page.items;
  });

// One vote per member per question: picking the same answer again clears it.
export const castGameVote = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      game_id: z.string().min(1),
      kind: z.enum(["Game", "Multiplayer"]),
      status: z.enum(["Working", "Not Working"]),
    })
  )
  .handler(async ({ data, context }) => {
    const votes = context.getBase44().entities.GameVote;
    const page = await votes.filter(
      { game_id: data.game_id, kind: data.kind, created_by_id: context.user.id },
      { limit: 1 }
    );
    const existing = page.items[0];
    if (existing?.status === data.status) {
      await votes.delete(existing.id);
      return { status: null };
    }
    if (existing) {
      await votes.update(existing.id, { status: data.status });
      return { status: data.status };
    }
    await votes.create({ ...data });
    return { status: data.status };
  });

/* Download counts */

// One row per build download, so the library can rank by popularity. Anyone can
// count a download (the library is public), the input is bounded and nothing is
// returned beyond the new row's id.
export const recordDownload = createServerFn({ method: "POST" })
  .validator(
    z.object({
      game_id: z.string().min(1),
      game_title: z.string().max(140).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    const row = await context.getBase44().entities.Download.create(data);
    return { id: row.id };
  });

const countByGame = async (base44, since) => {
  const { rows } = await db.entities.Download.aggregate({
    query: since ? { created_date: { $gte: since } } : {},
    groupBy: "game_id",
  });
  return Object.fromEntries(rows.map((row) => [row.game_id, row.count]));
};

// All-time, last 30 days and last 7 days in one call.
export const listDownloadCounts = createServerFn({ method: "GET" }).handler(async ({ context }) => {
  const base44 = context.getBase44();
  const daysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString();
  const [all, month, week] = await Promise.all([
    countByGame(base44),
    countByGame(base44, daysAgo(30)),
    countByGame(base44, daysAgo(7)),
  ]);
  return { all, month, week };
});

/* Quest benchmarks */

const BenchmarkFields = z.object({
  game_id: z.string().min(1),
  game_title: z.string().max(140).optional(),
  headset: z.enum(["Quest 2", "Quest 3", "Quest 3S", "Quest Pro"]),
  fps_avg: z.number().min(1).max(240),
  fps_low: z.number().min(0).max(240).optional(),
  preset: z.enum(["Low", "Medium", "High", "Ultra", "Custom"]).optional(),
  notes: z.string().max(500).optional(),
});

// Every community result, so the per-headset tables can be built in one read.
export const listBenchmarks = createServerFn({ method: "GET" }).handler(async ({ context }) => {
  const page = await context
    .getBase44()
    .entities.Benchmark.list({ sort: "-created_date", limit: 500 });
  return page.items;
});

export const createBenchmark = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(BenchmarkFields)
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const author = await callerIdentity(base44, context.user);
    return db.entities.Benchmark.create({
      ...data,
      author_name: author.name,
      author_avatar_url: author.avatar_url,
    });
  });

/* Bundles */

const BundleFields = z.object({
  title: z.string().min(1).max(140),
  description: z.string().max(4000).optional(),
  image_url: z.string().max(2000).optional(),
  screenshots: z.array(z.string().max(2000)).max(12).optional(),
  store_url: z.string().max(2000).optional(),
  game_ids: z.array(z.string().min(1)).max(120).optional(),
});

export const listBundles = createServerFn({ method: "GET" }).handler(async ({ context }) => {
  const page = await context.getBase44().entities.Bundle.list({ sort: "title", limit: 100 });
  return page.items;
});

export const getBundle = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(({ data, context }) =>
    context
      .getBase44()
      .entities.Bundle.get(data.id)
      .catch((error) => {
        if (error?.status === 404) return null;
        throw error;
      })
  );

// The bundle page shows the games it actually carries, in the order they were picked.
export const listBundleGames = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const bundle = await db.entities.Bundle.get(data.id).catch(() => null);
    if (!bundle?.game_ids?.length) return [];
    const games = await Promise.all(
      bundle.game_ids.map((id) => db.entities.Game.get(id).catch(() => null))
    );
    return games.filter(Boolean);
  });

export const createBundle = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(BundleFields)
  .handler(({ data, context }) => {
    requireAdmin(context);
    return context.getBase44().entities.Bundle.create(data);
  });

export const updateBundle = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(BundleFields.partial().extend({ id: z.string().min(1) }))
  .handler(({ data: { id, ...patch }, context }) => {
    requireAdmin(context);
    return context.getBase44().entities.Bundle.update(id, patch);
  });

export const deleteBundle = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1) }))
  .handler(({ data, context }) => {
    requireAdmin(context);
    return context.getBase44().entities.Bundle.delete(data.id);
  });

/* Guide */

const GuideFields = z.object({
  title: z.string().min(1).max(140),
  body: z.string().min(1).max(8000),
  image_url: z.string().max(2000).optional(),
  order: z.number().min(0).max(999).optional(),
});

export const listGuideSections = createServerFn({ method: "GET" }).handler(async ({ context }) => {
  const page = await context.getBase44().entities.GuideSection.list({ sort: "order", limit: 100 });
  return page.items;
});

// One call saves a new step or the edit of an existing one.
export const saveGuideSection = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(GuideFields.extend({ id: z.string().optional() }))
  .handler(async ({ data, context }) => {
    requireAdmin(context);
    const base44 = context.getBase44();
    const { id, ...fields } = data;
    if (id) return db.entities.GuideSection.update(id, fields);
    if (fields.order === undefined) {
      const page = await db.entities.GuideSection.list({ sort: "-order", limit: 1 });
      fields.order = (page.items[0]?.order ?? 0) + 1;
    }
    return db.entities.GuideSection.create(fields);
  });

export const deleteGuideSection = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1) }))
  .handler(({ data, context }) => {
    requireAdmin(context);
    return context.getBase44().entities.GuideSection.delete(data.id);
  });

/* App users (admin only) */

// The whole member list, so an admin can find someone and promote them.
export const listAppUsers = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    requireAdmin(context);
    const users = await context.getBase44().asServiceRole.entities.User.list();
    const rows = Array.isArray(users) ? users : users.items || [];
    return rows.map((user) => ({
      id: user.id,
      display_name: user.display_name,
      full_name: user.full_name,
      email: user.email,
      role: user.role || "user",
      discord_name: user.discord_name,
      avatar_url: user.avatar_url || user.discord_avatar_url,
      created_date: user.created_date,
    }));
  });

// Only the role changes, and never the caller's own, so an admin cannot lock
// themselves out of the manage area.
export const setUserRole = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1), role: z.enum(["admin", "user"]) }))
  .handler(async ({ data, context }) => {
    requireAdmin(context);
    if (data.id === context.user.id) {
      throw Object.assign(new Error("You cannot change your own role."), { status: 400 });
    }
    const user = await context.getBase44().asServiceRole.entities.User.update(data.id, { role: data.role });
    return { id: user.id, role: user.role };
  });

// An admin account starts as an invitation: the platform emails the person a
// link and they choose their own password. Passwords are never set from here.
export const inviteAdmin = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ email: z.string().email().max(200) }))
  .handler(async ({ data, context }) => {
    requireAdmin(context);
    await context.getBase44().users.inviteUser(data.email.trim().toLowerCase(), "admin");
    return { invited: true };
  });

/* Languages */

// The languages a member plays in, used by the library's language filter.
export const savePlayLanguages = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ languages: z.array(z.string().max(40)).max(20) }))
  .handler(({ data, context }) =>
    context.getBase44().asServiceRole.entities.User.update(context.user.id, {
      play_languages: data.languages,
    })
  );

// Renaming a language rewrites it on every build that carries it.
export const renameGameLanguage = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ from: z.string().min(1).max(40), to: z.string().min(1).max(40) }))
  .handler(async ({ data, context }) => {
    requireAdmin(context);
    const base44 = context.getBase44();
    const page = await db.entities.Game.list({ sort: "-created_date", limit: 200 });
    const key = data.from.trim().toLowerCase();
    const target = data.to.trim();
    const changes = page.items
      .filter((game) => (game.languages || []).some((language) => language.trim().toLowerCase() === key))
      .map((game) => ({
        id: game.id,
        languages: [
          ...new Set(
            (game.languages || []).map((language) =>
              language.trim().toLowerCase() === key ? target : language
            )
          ),
        ],
      }));
    if (changes.length) await db.entities.Game.bulkUpdate(changes);
    return { updated: changes.length };
  });

/* Build history */

// Importing a version list from a listing page: the page is read server-side and
// only the table's rows come back, so the editor never fetches anything itself.
export const fetchGameVersions = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ url: z.string().url().max(2000) }))
  .handler(async ({ data, context }) => {
    requireAdmin(context);
    const response = await fetch(data.url, {
      headers: { "user-agent": QSDB_UA, accept: "text/html" },
    }).catch(() => null);
    if (!response || !response.ok) {
      throw Object.assign(new Error("That page could not be read. Check the link and try again."), {
        status: 400,
      });
    }
    const rows = readVersionTable((await response.text()).slice(0, 2000000));
    if (!rows.length) {
      throw Object.assign(new Error("No version table was found on that page."), { status: 400 });
    }
    return { rows };
  });

/* Bulk edits */

// The settings the manage page can apply to many games at once. Only the fields
// actually picked are sent, so everything else on each game stays as it was.
const BulkFields = z.object({
  status: z.enum(["Ready", "Not in library", "Draft", "Archived"]).optional(),
  category: z.enum(["Games", "Apps", "Experiences", "Demos"]).optional(),
  price: z.string().max(20).optional(),
  content_rating: z.string().max(60).optional(),
  offline_play: z.boolean().optional(),
});

export const bulkUpdateGames = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ ids: z.array(z.string().min(1)).min(1).max(200), patch: BulkFields }))
  .handler(async ({ data, context }) => {
    requireAdmin(context);
    const patch = Object.fromEntries(Object.entries(data.patch).filter(([, value]) => value !== undefined));
    if (!Object.keys(patch).length) return { updated: 0 };
    const base44 = context.getBase44();
    await db.entities.Game.bulkUpdate(data.ids.map((id) => ({ id, ...patch })));
    // A library-wide edit is one Discord post, never one per game.
    try {
      const page = await db.entities.Game.filter({ id: { $in: data.ids } }, { limit: 200 });
      await announceBatch(base44, { kind: "updated", games: page.items });
    } catch {
      /* the edit stands even if Discord cannot be told */
    }
    return { updated: data.ids.length };
  });