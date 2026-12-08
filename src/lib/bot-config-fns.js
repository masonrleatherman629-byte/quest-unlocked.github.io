import { apiFetch } from "@/lib/api";

const dataOf = (arg) => arg?.data ?? arg ?? {};
const DEFAULTS = {
  enabled: true,
  bot_name: "Quest Unlocked",
  bot_avatar_url: "",
  updates_channel_id: "",
  new_games_channel_id: "",
  leaks_channel_id: "",
  requests_channel_id: "",
  refused_requests_channel_id: "",
  approved_requests_channel_id: "",
  deleted_requests_channel_id: "",
  include_image: true,
  ping_role: true,
  updates_events: ["Game update", "Digest", "Site online"],
  leaks_events: ["New game", "Game update"],
};
const me = async () => (await apiFetch("/api/auth/me")).user || null;
const requireAdmin = async () => {
  const user = await me();
  if (!user?.admin) throw new Error("Administrator permission required.");
  return user;
};
const readConfig = async () => (await apiFetch("/api/entities/BotConfig?limit=1")).items?.[0] || null;
const botUnavailable = () => { throw new Error("Discord bot actions are not connected to the Cloudflare Worker yet. The settings can be saved, but sending and testing messages are not available."); };

export async function getBotConfig() {
  const user = await me();
  if (!user?.admin) return { ...DEFAULTS };
  return { ...DEFAULTS, ...(await readConfig() || {}) };
}
export async function getBotIdentity() {
  await requireAdmin();
  return { ok: false, detail: "Discord bot credentials have not been connected to the Worker." };
}
export async function saveBotConfig(arg) {
  await requireAdmin();
  const fields = dataOf(arg);
  const existing = await readConfig();
  if (existing) return (await apiFetch("/api/entities/BotConfig/" + encodeURIComponent(existing.id), { method: "PUT", body: JSON.stringify(fields) })).item;
  return (await apiFetch("/api/entities/BotConfig", { method: "POST", body: JSON.stringify(fields) })).item;
}
export async function autoPostBotMessage() { await requireAdmin(); return botUnavailable(); }
export async function announceAddedGames() { await requireAdmin(); return { sent: 0, disabled: true, detail: "Discord bot credentials are not connected." }; }
export async function testBotWebhook() { await requireAdmin(); return botUnavailable(); }
export async function sendBotMessage() { await requireAdmin(); return botUnavailable(); }
