const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import { secrets } from "base44:runtime";

// The site's Discord bot: one settings record decides which event reaches which
// channel, and the bot's own token lets it post there as itself.
export const BOT_EVENTS = ["New game", "Game update", "Digest", "Site online"];

const APP_URL = "https://questunlocked-back.db.app";
const AVATAR_URL =
  "https://media.db.com/images/public/6afdd17d5897428569d3106f/839e25a01_generated_image.png";
const GREEN = 0x23a559;
const BLUE = 0x00a8fc;
const RED = 0xed4245;
const GRAY = 0x64748b;
const API = "https://discord.com/api/v10";

// Which saved setting holds each channel's id. New games, game/site updates and
// the three request-status channels are separate destinations.
const CHANNEL_FIELDS = {
  updates: "updates_channel_id",
  leaks: "leaks_channel_id",
  new_games: "new_games_channel_id",
  requests: "requests_channel_id",
  refused_requests: "refused_requests_channel_id",
  approved_requests: "approved_requests_channel_id",
  deleted_requests: "deleted_requests_channel_id",
};

export const BOT_DEFAULTS = {
  enabled: true,
  bot_name: "Quest Unlocked",
  bot_avatar_url: AVATAR_URL,
  include_image: true,
  ping_role: true,
  updates_channel_id: "",
  new_games_channel_id: "",
  leaks_channel_id: "",
  requests_channel_id: "",
  refused_requests_channel_id: "",
  approved_requests_channel_id: "",
  deleted_requests_channel_id: "",
  // The updates channel is for game updates, digests and site news — not new games.
  updates_events: ["Game update", "Digest", "Site online"],
  leaks_events: ["New game", "Game update"],
};

const readSecret = (name) => {
  try {
    return secrets.get(name) || "";
  } catch {
    return "";
  }
};

// One record holds the settings; anything unset falls back to the defaults.
export const readBotConfig = async (base44) => {
  try {
    const page = await db.entities.BotConfig.list({ limit: 1 });
    return { ...BOT_DEFAULTS, ...(page.items?.[0] || {}) };
  } catch {
    return { ...BOT_DEFAULTS };
  }
};

// One message through the bot's own token, with Discord's answer kept so a
// missing token, a wrong channel id and a missing permission read differently.
const send = async (channelId, payload) => {
  const token = readSecret("DISCORD_BOT_TOKEN");
  if (!token) {
    return { ok: false, detail: "No bot token is saved yet. Add DISCORD_BOT_TOKEN under Secrets." };
  }
  if (!channelId) {
    return { ok: false, detail: "This channel has no id saved yet. Paste the channel id in the bot settings." };
  }
  try {
    const response = await fetch(`${API}/channels/${channelId}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bot ${token}` },
      body: JSON.stringify(payload),
    });
    if (response.ok) return { ok: true, detail: "Discord accepted the message." };
    const text = await response.text();
    return { ok: false, detail: `Discord answered ${response.status}: ${text.slice(0, 200)}` };
  } catch (error) {
    return { ok: false, detail: `Discord could not be reached (${error.message}).` };
  }
};

// Discord refuses the whole message when an image link is not absolute, and some
// covers are stored as app-relative paths, so only full links are attached.
const absoluteImage = (value) => {
  const url = (value || "").trim();
  if (!/^https?:\/\//i.test(url)) return "";
  return url;
};

const clamp = (value, max) => (value ? String(value).slice(0, max) : value);

const formatDate = (value) => {
  if (!value) return "Not specified";
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
};

// The footer carries the bot's avatar and a label, the way the reference posts do.
const footerFor = (config, label) => ({
  text: `Quest Unlocked • ${label}`,
  icon_url: absoluteImage(config.bot_avatar_url) || undefined,
});

const wants = (config, channel, event) => (config[`${channel}_events`] || []).includes(event);

// The role an announcement tags, e.g. @VRGames. The saved id wins while it still
// belongs to the channel's server; otherwise the role is looked up by name
// there, so a replaced token or a re-created role is still tagged.
const PING_ROLE_NAMES = ["vrgamesping", "vrgames", "vr", "updateping", "update ping"];

const nameKey = (value) => (value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

const resolvePingRole = async (channelId, savedId) => {
  const token = readSecret("DISCORD_BOT_TOKEN");
  if (!token || !channelId) return savedId;
  const auth = { authorization: `Bot ${token}` };
  try {
    const channel = await fetch(`${API}/channels/${channelId}`, { headers: auth });
    if (!channel.ok) return savedId;
    const { guild_id: guildId } = await channel.json();
    const response = await fetch(`${API}/guilds/${guildId}/roles`, { headers: auth });
    if (!response.ok) return savedId;
    const roles = await response.json();
    if (!Array.isArray(roles)) return savedId;
    if (savedId && roles.some((role) => role.id === savedId)) return savedId;
    for (const name of PING_ROLE_NAMES) {
      const match = roles.find((role) => nameKey(role.name) === name);
      if (match) return match.id;
    }
    return savedId;
  } catch {
    return savedId;
  }
};

// Post to a set of channels by name. Ping only when asked (never on the request
// channels), and only on channels that actually have an id saved.
const postTo = async (config, channels, payload, { ping = true } = {}) => {
  if (!config || config.enabled === false) return 0;
  let sent = 0;
  for (const channel of channels) {
    const id = config[CHANNEL_FIELDS[channel]];
    if (!id) continue;
    let body = payload;
    if (ping && config.ping_role !== false && !payload.content) {
      const role = await resolvePingRole(id, readSecret("DISCORD_PING_ROLE_ID"));
      if (role) body = { ...payload, content: `<@&${role}>`, allowed_mentions: { parse: ["roles"] } };
    }
    const result = await send(id, body);
    if (result.ok) sent += 1;
  }
  return sent;
};

// Kept for the admin panel's manual post tool.
export const postToChannels = async (config, channels, payload) =>
  postTo(config, channels, payload, { ping: true });

// Which bot the saved token belongs to, so the panel can offer that bot's own
// invite link even after the token is replaced.
export const readBotIdentity = async () => {
  const token = readSecret("DISCORD_BOT_TOKEN");
  if (!token) return { ok: false, detail: "No bot token is saved yet. Add DISCORD_BOT_TOKEN under Secrets." };
  try {
    const response = await fetch(`${API}/users/@me`, {
      headers: { authorization: `Bot ${token}` },
    });
    if (!response.ok) {
      return { ok: false, detail: `Discord answered ${response.status} for this token.` };
    }
    const bot = await response.json();
    return { ok: true, id: bot.id, username: bot.username };
  } catch (error) {
    return { ok: false, detail: `Discord could not be reached (${error.message}).` };
  }
};

// A test post that hands back Discord's own answer, so a missing token, a wrong
// channel id and a bot that is not in the server can be told apart.
export const testChannel = async (config, channel) => {
  const role = config?.ping_role === false ? "" : readSecret("DISCORD_PING_ROLE_ID");
  return send(config?.[CHANNEL_FIELDS[channel]], {
    content: `${role ? `<@&${role}> ` : ""}Bot test from Quest Unlocked — this channel is connected.`,
    allowed_mentions: { parse: ["roles"] },
  });
};

// The first Gofile mirror on a game, if one is set — the download link the
// new-game post points at. Falls back to the main download_url, then the page.
const gofileLink = (game) => {
  const mirror = (game.mirrors || []).find(
    (m) => /gofile/i.test(m.label || "") || /gofile/i.test(m.url || "")
  );
  if (mirror?.url) return mirror.url;
  return (game.download_url || "").trim();
};

const gameLine = (game) =>
  [game.developer, game.version && `build ${game.version}`, game.category]
    .filter(Boolean)
    .join(" · ");

// One new game, posted to #new-games in the reference style. The Links field
// points at the Gofile mirror when one is set, otherwise the game page.
const newGamePayload = (config, game) => {
  const download = gofileLink(game);
  const pageUrl = `${APP_URL}/games/${game.id}`;
  const links = download
    ? `[Download here](${download})`
    : `Visit the [game page](${pageUrl}) for download links.`;
  return {
    embeds: [
      {
        author: { name: config.bot_name || "Quest Unlocked", icon_url: absoluteImage(config.bot_avatar_url) || undefined },
        title: "🎮 New Game Added!",
        url: pageUrl,
        description: `**${clamp(game.title, 250)}** has just been added to our collection!\nExperience the latest addition to our gaming library. Visit the game page to learn more about this exciting release. ✨`,
        color: GREEN,
        fields: [
          {
            name: "📋 Game Information",
            value: clamp(
              `📅 Release Date: ${formatDate(game.release_date)}\n🎯 Genres: ${(game.genres || []).join(", ") || "Not specified"}\n🧑\u200d💻 Developer: ${game.developer || "Not specified"}`,
              1024
            ),
            inline: true,
          },
          { name: "💿 Version", value: clamp(game.version ? `Build ${game.version}` : "Not specified", 1024), inline: true },
          { name: "🌐 Links", value: clamp(links, 1024), inline: true },
          ...(game.description
            ? [{ name: "📝 Overview", value: clamp(game.description, 1024), inline: false }]
            : []),
        ],
        footer: footerFor(config, "New Game Alert"),
        timestamp: new Date().toISOString(),
      },
    ],
  };
};

// One game update, posted to #updates.
const updatePayload = (config, game, changed = []) => {
  const pageUrl = `${APP_URL}/games/${game.id}`;
  return {
    embeds: [
      {
        author: { name: config.bot_name || "Quest Unlocked", icon_url: absoluteImage(config.bot_avatar_url) || undefined },
        title: "🔄 Game Updated",
        url: pageUrl,
        description: `**${clamp(game.title, 250)}** has been updated.\nWhat's fresh on Quest Unlocked today.`,
        color: BLUE,
        fields: [
          {
            name: "📋 Game Information",
            value: clamp(`🧑\u200d💻 Developer: ${game.developer || "Not specified"}\n💿 Version: ${game.version ? `Build ${game.version}` : "Not specified"}`, 1024),
            inline: true,
          },
          { name: "🌐 Links", value: clamp(`Visit the [game page](${pageUrl}) for download links.`, 1024), inline: true },
          ...(changed.length
            ? [{ name: "✏️ What Changed", value: clamp(changed.join(", "), 1024), inline: false }]
            : []),
        ],
        footer: footerFor(config, "Updates"),
        timestamp: new Date().toISOString(),
      },
    ],
  };
};

// New games go to the new-games channel (and #leaks if it wants them), never #updates.
export const announceNewGame = async (base44, game) => {
  const config = await readBotConfig(base44);
  const channels = ["new_games"];
  if (wants(config, "leaks", "New game")) channels.push("leaks");
  return postTo(config, channels, newGamePayload(config, game), { ping: true });
};

// Updates to an existing game go to #updates (and #leaks if it wants them).
export const announceGameUpdate = async (base44, game, changed = []) => {
  const config = await readBotConfig(base44);
  const channels = [];
  if (wants(config, "updates", "Game update")) channels.push("updates");
  if (wants(config, "leaks", "Game update")) channels.push("leaks");
  return postTo(config, channels, updatePayload(config, game, changed), { ping: true });
};

// One post for a run of changes, so adding or editing many games in one go never
// floods the channel with a message per game.
export const announceBatch = async (base44, { kind = "added", games = [], total = 0 }) => {
  const list = (games || []).filter(Boolean);
  if (!list.length) return 0;
  const updated = kind === "updated";
  const config = await readBotConfig(base44);
  const lines = list.slice(0, 25).map(
    (game) => `• **${clamp(game.title, 120)}**${game.version ? ` — \`${game.version}\`` : ""}`
  );
  if (list.length > 25) lines.push(`…and ${list.length - 25} more`);
  const count = list.length;
  const payload = {
    embeds: [
      {
        author: { name: config.bot_name || "Quest Unlocked", icon_url: absoluteImage(config.bot_avatar_url) || undefined },
        title: updated ? `${count} ${count === 1 ? "game" : "games"} updated` : `${count} ${count === 1 ? "game" : "games"} added to the library`,
        description: clamp(
          `${updated ? "What's fresh on Quest Unlocked today. Patches, builds, and new versions from the past day." : "New builds just landed in the library."}\n\n**What's new**\n${lines.join("\n")}${total ? `\n\nThe library now holds ${total} games.` : ""}`,
          4000
        ),
        color: updated ? BLUE : GREEN,
        image: absoluteImage(list[0].image_url) ? { url: absoluteImage(list[0].image_url) } : undefined,
        footer: footerFor(config, updated ? "Updates" : "New Game Alert"),
        timestamp: new Date().toISOString(),
      },
    ],
  };
  const channels = [];
  if (updated) {
    if (wants(config, "updates", "Game update")) channels.push("updates");
    if (wants(config, "leaks", "Game update")) channels.push("leaks");
  } else {
    channels.push("new_games");
    if (wants(config, "leaks", "New game")) channels.push("leaks");
  }
  return postTo(config, channels, payload, { ping: true });
};

export const announceSiteOnline = async (base44) => {
  const config = await readBotConfig(base44);
  const payload = {
    embeds: [
      {
        author: { name: config.bot_name || "Quest Unlocked", icon_url: absoluteImage(config.bot_avatar_url) || undefined },
        title: "The library is back online",
        description: `Browsing and downloads are open again: ${APP_URL}`,
        color: GREEN,
        footer: footerFor(config, "Site Status"),
        timestamp: new Date().toISOString(),
      },
    ],
  };
  const channels = wants(config, "updates", "Site online") ? ["updates"] : [];
  return postTo(config, channels, payload, { ping: true });
};

// A request's status change posts to its own channel and never pings anyone.
const REQUEST_META = {
  refused: { label: "Request Refused", color: RED, icon: "💔", status: "Rejected" },
  approved: { label: "Request Approved", color: GREEN, icon: "🎉", status: "Approved" },
  deleted: { label: "Request Deleted", color: GRAY, icon: "🗑️", status: "Deleted" },
};

// A store link pasted into the request's details, shown as the "Store Page" line.
const storeLink = (request) => {
  const match = (request?.details || "").match(/https?:\/\/[^\s)]+/i);
  return match ? match[0] : "";
};

const requestGameInfo = (request) => {
  const store = storeLink(request);
  return clamp(
    `Title: ${request.title || "Unknown"}\nRequested By: ${request.requester_name || "Unknown"}${store ? `\nStore Page: [View store](${store})` : ""}`,
    1024
  );
};

export const announceRequestStatus = async (base44, { kind, request }) => {
  const meta = REQUEST_META[kind];
  if (!meta || !request) return 0;
  const config = await readBotConfig(base44);
  const title = clamp(`${meta.icon} Status Update: ${request.title} ${meta.icon}`, 256);
  let description;
  let fields;
  if (kind === "approved") {
    description =
      "🎉 VICTORY ACHIEVED! 🎉\nThe community has united, and this request has been **APPROVED!**\nThank you to everyone who supported this journey. 🌟\nStay tuned for the next steps!";
    fields = [
      { name: "📊 Final Status", value: "Final Status: **Approved**", inline: false },
      { name: "🎮 Game Information", value: requestGameInfo(request), inline: false },
      {
        name: "🎋 Next Steps",
        value: "1. Request will be processed by our team\n2. Game will be added to our library\n3. Stay tuned for the announcement!",
        inline: false,
      },
    ];
  } else if (kind === "refused") {
    description =
      "Request Update 💔\nWe regret to inform that this request didn't meet our requirements.\n\n✨ Stay determined! New adventures await! The request stays visible with its reason, and the game can be re-requested later.";
    fields = [
      { name: "📊 Final Status", value: "Final Status: **Rejected**", inline: false },
      { name: "🎮 Game Information", value: requestGameInfo(request), inline: false },
      { name: "❌ Rejection Details", value: clamp(`\`\`\`\n- Declined by the team\n- This request did not meet our current requirements\n\`\`\``, 1024), inline: false },
    ];
  } else {
    const stamp = new Date().toISOString().replace("T", " ").slice(0, 19);
    description =
      "🗑️ Request Removed 🗑️\nThis game request has been removed from our system.\nQuestions? Our moderators are here to help! 💫";
    fields = [
      { name: "📊 Final Status", value: "Final Status: **Deleted**", inline: false },
      { name: "🎮 Game Information", value: requestGameInfo(request), inline: false },
      {
        name: "🗑️ Deletion Information",
        value: clamp(`\`\`\`\n- This request has been removed from the system\n- Reason: Removed by an administrator\n- Deleted at: ${stamp}\n\`\`\``, 1024),
        inline: false,
      },
    ];
  }
  const payload = {
    embeds: [
      {
        author: { name: config.bot_name || "Quest Unlocked", icon_url: absoluteImage(config.bot_avatar_url) || undefined },
        title,
        url: `${APP_URL}/requests`,
        description: clamp(description, 4000),
        color: meta.color,
        fields,
        footer: { text: `Quest Unlocked • Status: ${meta.status}`, icon_url: absoluteImage(config.bot_avatar_url) || undefined },
        timestamp: new Date().toISOString(),
      },
    ],
  };
  const channel = `${kind}_requests`;
  return postTo(config, [channel], payload, { ping: false });
};

// A brand-new request, posted to #requests so the community sees what was just
// filed. No ping — the request channels are announcement-only.
export const announceNewRequest = async (base44, request) => {
  const config = await readBotConfig(base44);
  const store = storeLink(request);
  const payload = {
    embeds: [
      {
        author: { name: config.bot_name || "Quest Unlocked", icon_url: absoluteImage(config.bot_avatar_url) || undefined },
        title: "🕹️ New Game Request 🕹️",
        url: `${APP_URL}/requests`,
        description: clamp(
          `A New Adventure Awaits! ✨\n**${clamp(request.title, 250)}** has entered the arena! Your support can make this dream a reality.\nEvery voice counts in this epic journey!`,
          4000
        ),
        color: BLUE,
        fields: [
          {
            name: "🎮 Game Information",
            value: clamp(`Title: ${request.title || "Unknown"}${store ? `\nStore Page: [View store](${store})` : ""}`, 1024),
            inline: false,
          },
          {
            name: "👤 Request Details",
            value: clamp(`Submitted By: ${request.requester_name || "Unknown"}\nRequest ID: ${(request.id || "").slice(-8) || "—"}`, 1024),
            inline: true,
          },
          { name: "📊 Status", value: "Status: Awaiting review", inline: true },
          {
            name: "📝 How to Support",
            value: "1. Visit the Quest Unlocked request page\n2. Leave a comment with your thoughts\n3. The team reviews every request",
            inline: false,
          },
        ],
        footer: footerFor(config, "Game Request System"),
        timestamp: new Date().toISOString(),
      },
    ],
  };
  return postTo(config, ["requests"], payload, { ping: false });
};

// The digest itself is a room: it counts the day's changes and keeps a cooldown
// so one busy day never posts the same summary twice.
export const checkDigest = async (base44) => {
  try {
    return await db.asServiceRole.actors.DiscordDigest("digest").check({ min: 5 });
  } catch {
    return null;
  }
};