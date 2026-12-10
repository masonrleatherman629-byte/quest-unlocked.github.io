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

export async function getBotConfig() {
  const user = await me();
  if (!user?.admin) return { ...DEFAULTS };
  return { ...DEFAULTS, ...(await readConfig() || {}) };
}
export async function getBotIdentity() {
  await requireAdmin();
  return apiFetch("/api/bot/identity");
}
export async function saveBotConfig(arg) {
  await requireAdmin();
  const fields = dataOf(arg);
  const existing = await readConfig();
  if (existing) return (await apiFetch("/api/entities/BotConfig/" + encodeURIComponent(existing.id), { method: "PUT", body: JSON.stringify(fields) })).item;
  return (await apiFetch("/api/entities/BotConfig", { method: "POST", body: JSON.stringify(fields) })).item;
}
export async function autoPostBotMessage(arg) {
  await requireAdmin();
  const { channel } = dataOf(arg);
  return apiFetch("/api/bot/auto", { method: "POST", body: JSON.stringify({ channel }) });
}
export async function announceAddedGames() {
  await requireAdmin();
  return apiFetch("/api/bot/auto", { method: "POST", body: JSON.stringify({ channel: "new_games" }) });
}
export async function testBotWebhook(arg) {
  await requireAdmin();
  const { channel } = dataOf(arg);
  return apiFetch("/api/bot/test", { method: "POST", body: JSON.stringify({ channel }) });
}
export async function sendBotMessage(arg) {
  await requireAdmin();
  const { channel, message, image_url: imageUrl } = dataOf(arg);
  return apiFetch("/api/bot/message", { method: "POST", body: JSON.stringify({ channel, message, image_url: imageUrl }) });
}
