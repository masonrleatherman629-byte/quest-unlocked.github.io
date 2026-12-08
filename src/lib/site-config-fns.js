import { apiFetch } from "@/lib/api";

const DEFAULT_MESSAGE = "We're upgrading the library. Browsing and downloads are paused for a short while — thanks for your patience.";
const dataOf = (arg) => arg?.data ?? arg ?? {};
const me = async () => (await apiFetch("/api/auth/me")).user || null;
const readConfig = async () => (await apiFetch("/api/entities/SiteConfig?limit=1")).items?.[0] || null;
const saveConfig = async (fields) => {
  const existing = await readConfig();
  if (existing) return (await apiFetch("/api/entities/SiteConfig/" + encodeURIComponent(existing.id), { method: "PUT", body: JSON.stringify(fields) })).item;
  return (await apiFetch("/api/entities/SiteConfig", { method: "POST", body: JSON.stringify(fields) })).item;
};
export async function getSiteConfig() {
  const config = await readConfig();
  return { maintenance: Boolean(config?.maintenance), message: config?.message || DEFAULT_MESSAGE, discord_url: config?.discord_url || "" };
}
export async function setDiscordUrl(arg) {
  if (!(await me())?.admin) throw new Error("Administrator permission required.");
  return saveConfig({ discord_url: (dataOf(arg).discord_url || "").trim() });
}
export async function setMaintenance(arg) {
  if (!(await me())?.admin) throw new Error("Administrator permission required.");
  const fields = dataOf(arg);
  return saveConfig({ maintenance: Boolean(fields.maintenance), message: (fields.message || "").trim() });
}
