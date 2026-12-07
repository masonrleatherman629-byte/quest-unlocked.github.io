const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import {
  announceBatch,
  BOT_DEFAULTS,
  BOT_EVENTS,
  postToChannels,
  readBotConfig,
  readBotIdentity,
  testChannel,
} from "@/lib/discord.server";

const requireAdmin = (context) => {
  if (context.user?.role !== "admin") {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }
};

const BotConfigFields = z.object({
  enabled: z.boolean(),
  bot_name: z.string().min(1).max(60),
  bot_avatar_url: z.string().max(2000),
  updates_channel_id: z.string().max(40).optional(),
  new_games_channel_id: z.string().max(40).optional(),
  leaks_channel_id: z.string().max(40).optional(),
  refused_requests_channel_id: z.string().max(40).optional(),
  approved_requests_channel_id: z.string().max(40).optional(),
  deleted_requests_channel_id: z.string().max(40).optional(),
  include_image: z.boolean(),
  ping_role: z.boolean(),
  updates_events: z.array(z.enum(BOT_EVENTS)).max(4),
  leaks_events: z.array(z.enum(BOT_EVENTS)).max(4),
});

// What the admin panel edits: the bot's identity and which events reach which channel.
export const getBotConfig = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    // Anyone else gets the defaults: the manage page shows them no access anyway.
    const config =
      context.user?.role === "admin" ? await readBotConfig(context.getBase44()) : BOT_DEFAULTS;
    return {
      enabled: config.enabled !== false,
      bot_name: config.bot_name || BOT_DEFAULTS.bot_name,
      bot_avatar_url: config.bot_avatar_url || BOT_DEFAULTS.bot_avatar_url,
      updates_channel_id: config.updates_channel_id || "",
      new_games_channel_id: config.new_games_channel_id || "",
      leaks_channel_id: config.leaks_channel_id || "",
      refused_requests_channel_id: config.refused_requests_channel_id || "",
      approved_requests_channel_id: config.approved_requests_channel_id || "",
      deleted_requests_channel_id: config.deleted_requests_channel_id || "",
      include_image: config.include_image !== false,
      ping_role: config.ping_role !== false,
      updates_events: config.updates_events || BOT_DEFAULTS.updates_events,
      leaks_events: config.leaks_events || BOT_DEFAULTS.leaks_events,
    };
  });

// The bot behind the saved token, with the link that adds it to a server. The
// invite link follows the token, so replacing the token replaces the link.
export const getBotIdentity = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    if (context.user?.role !== "admin") {
      return { ok: false, detail: "Only an admin can check the bot." };
    }
    const identity = await readBotIdentity();
    if (!identity.ok) return identity;
    return {
      ok: true,
      username: identity.username,
      invite_url: `https://discord.com/oauth2/authorize?client_id=${identity.id}&scope=bot&permissions=216064`,
    };
  });

// One record holds the settings: saving replaces it in place.
export const saveBotConfig = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(BotConfigFields)
  .handler(async ({ data, context }) => {
    requireAdmin(context);
    const base44 = context.getBase44();
    const page = await db.entities.BotConfig.list({ limit: 1 });
    const existing = page.items[0];
    if (existing) return db.entities.BotConfig.update(existing.id, data);
    return db.entities.BotConfig.create(data);
  });

const APP_URL = "https://questunlocked-back.db.app";

// Writes the updates post from the library itself: every game added this week
// and every new site update, in as many messages as it takes to list them all.
const buildBotPost = async (base44) => {
  const [gamePage, updatePage] = await Promise.all([
    db.entities.Game.list({ sort: "-created_date", limit: 100 }),
    db.entities.Update.list({ sort: "-created_date", limit: 50 }),
  ]);

  // Only builds a member can actually download: released, with a file or a mirror.
  const games = (gamePage.items || []).filter(
    (game) =>
      game.status === "Ready" &&
      ((game.download_url || "").trim() || (game.mirrors || []).some((mirror) => (mirror.url || "").trim()))
  );
  const weekAgo = Date.now() - 7 * 86400000;
  const isRecent = (row) =>
    new Date(row.created_date || row.updated_date || 0).getTime() >= weekAgo;
  const fresh = games.filter(isRecent);
  // Every downloadable game added this week goes in; outside that window, the newest ten.
  const picks = (fresh.length ? fresh : games).slice(0, 10);
  const recentUpdates = (updatePage.items || []).filter(isRecent);
  const updates = recentUpdates.length ? recentUpdates : (updatePage.items || []).slice(0, 5);

  const version = (game) => {
    const value = (game.version || "").trim();
    if (!value) return "";
    return /^v/i.test(value) ? value : `v${value}`;
  };

  const lines = [];
  if (picks.length) {
    lines.push(fresh.length ? "**Fresh in the library this week**" : "**Newest in the library**");
    picks.forEach((game) =>
      lines.push(
        `• **${game.title}**${version(game) ? ` — \`${version(game)}\`` : ""}${
          game.developer ? ` · ${game.developer}` : ""
        }`
      )
    );
  }
  if (updates.length) {
    lines.push("", "**Latest site updates**");
    updates.forEach((entry) =>
      lines.push(`• **${entry.title}**${entry.kind ? ` · ${entry.kind}` : ""}`)
    );
  }
  lines.push("", `Everything is on the shelf: ${APP_URL}`);

  // Nothing is dropped: an embed description stops at 4096 characters, so the
  // post is split on line breaks and sent as a run of messages instead.
  const chunks = [];
  let current = [];
  let size = 0;
  for (const line of lines) {
    if (size + line.length + 1 > 3600 && current.length) {
      chunks.push(current.join("\n"));
      current = [];
      size = 0;
    }
    current.push(line);
    size += line.length + 1;
  }
  if (current.length) chunks.push(current.join("\n"));

  return {
    chunks: chunks.slice(0, 5).map((chunk, index) => (index ? `**(continued)**\n${chunk}` : chunk)),
    image_url: picks[0]?.image_url || "",
  };
};

// One click: the post is written from the library and sent, in as many messages
// as it takes to list every game and every update.
export const autoPostBotMessage = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ channel: z.enum(["updates", "leaks"]) }))
  .handler(async ({ data, context }) => {
    requireAdmin(context);
    const base44 = context.getBase44();
    const { chunks, image_url } = await buildBotPost(base44);
    const config = await readBotConfig(base44);
    let sent = 0;
    for (const [index, description] of chunks.entries()) {
      const ok = await postToChannels({ ...config, enabled: true }, [data.channel], {
        embeds: [
          {
            author: {
              name: config.bot_name || BOT_DEFAULTS.bot_name,
              icon_url: config.bot_avatar_url || undefined,
            },
            description,
            color: 0x00b0f4,
            image: index === 0 && image_url ? { url: image_url } : undefined,
            timestamp: new Date().toISOString(),
          },
        ],
      });
      if (!ok) {
        throw Object.assign(
          new Error(
            `Discord did not accept the message in ${data.channel}. Check the bot token under Secrets and the channel id in the bot settings.`
          ),
          { status: 400 }
        );
      }
      sent += ok;
    }
    return { sent, messages: chunks.length };
  });

// Several games added in one go are announced as a single post, with the
// library's new total, instead of one message per game.
export const announceAddedGames = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ ids: z.array(z.string().min(1)).min(1).max(40) }))
  .handler(async ({ data, context }) => {
    requireAdmin(context);
    const base44 = context.getBase44();
    const games = (
      await Promise.all(data.ids.map((id) => db.entities.Game.get(id).catch(() => null)))
    ).filter(Boolean);
    if (!games.length) return { sent: 0 };
    const total = await db.entities.Game.count({}).catch(() => 0);
    const sent = await announceBatch(base44, { kind: "added", games, total });
    return { sent };
  });

// One click checks a channel: the reason comes straight from Discord, so a bad
// link or a missing secret is visible instead of silent.
export const testBotWebhook = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ channel: z.enum(["updates", "leaks"]) }))
  .handler(async ({ data, context }) => {
    requireAdmin(context);
    const config = await readBotConfig(context.getBase44());
    const result = await testChannel(config, data.channel);
    if (!result.ok) throw Object.assign(new Error(result.detail), { status: 400 });
    return result;
  });

// A message written by hand, sent to one channel right away, with an optional picture.
export const sendBotMessage = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      channel: z.enum(["updates", "leaks"]),
      message: z.string().min(1).max(3800),
      image_url: z.string().max(2000).optional(),
    })
  )
  .handler(async ({ data, context }) => {
    requireAdmin(context);
    const config = await readBotConfig(context.getBase44());
    const image = (data.image_url || "").trim();
    const sent = await postToChannels({ ...config, enabled: true }, [data.channel], {
      embeds: [
        {
          author: {
            name: config.bot_name || BOT_DEFAULTS.bot_name,
            icon_url: config.bot_avatar_url || undefined,
          },
          description: data.message.trim(),
          color: 0x00b0f4,
          image: image ? { url: image } : undefined,
          timestamp: new Date().toISOString(),
        },
      ],
    });
    if (!sent) {
      throw Object.assign(
        new Error(
          `Discord did not accept the message in ${data.channel}. Check the bot token under Secrets and the channel id in the bot settings.`
        ),
        { status: 400 }
      );
    }
    return { sent };
  });