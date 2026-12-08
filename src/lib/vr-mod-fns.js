import { apiFetch } from "@/lib/api";
import { callerIdentity } from "@/lib/server-fns";

const dataOf = (arg) => arg?.data ?? arg ?? {};
const me = async () => (await apiFetch("/api/auth/me")).user || null;
const list = async () => (await apiFetch("/api/entities/VrMod?sort=-created_date&limit=500")).items || [];
const get = async (id) => {
  try { return (await apiFetch("/api/entities/VrMod/" + encodeURIComponent(id))).item || null; }
  catch (error) { if (/404|not found/i.test(error.message)) return null; throw error; }
};
export async function listVrMods() { return (await list()).filter((mod) => mod.approved !== false); }
export async function listVrModsForAdmin() { const user = await me(); return user?.admin ? list() : []; }
export async function createVrMod(arg) {
  const user = await me();
  if (!user) throw new Error("Sign in to submit a VR mod.");
  const author = await callerIdentity(null, user);
  return (await apiFetch("/api/entities/VrMod", { method: "POST", body: JSON.stringify({ ...dataOf(arg), submitter_name: author.name, approved: Boolean(user.admin) }) })).item;
}
export async function approveVrMod(arg) {
  if (!(await me())?.admin) throw new Error("Administrator permission required.");
  return (await apiFetch("/api/entities/VrMod/" + encodeURIComponent(dataOf(arg).id), { method: "PUT", body: JSON.stringify({ approved: true }) })).item;
}
export async function updateVrMod(arg) {
  if (!(await me())?.admin) throw new Error("Administrator permission required.");
  const { id, ...patch } = dataOf(arg);
  return (await apiFetch("/api/entities/VrMod/" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify(patch) })).item;
}
export async function deleteVrMod(arg) {
  if (!(await me())?.admin) throw new Error("Administrator permission required.");
  return apiFetch("/api/entities/VrMod/" + encodeURIComponent(dataOf(arg).id), { method: "DELETE" });
}
export async function getVrMod(arg) { return get(dataOf(arg).id); }
export async function listVrModsForGame(arg) {
  const key = (dataOf(arg).title || "").trim().toLowerCase();
  return (await list()).filter((mod) => mod.approved !== false && (mod.title || "").trim().toLowerCase() === key);
}
