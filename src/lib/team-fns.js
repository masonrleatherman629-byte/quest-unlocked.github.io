import { apiFetch } from "@/lib/api";

const dataOf = (arg) => arg?.data ?? arg ?? {};
const me = async () => (await apiFetch("/api/auth/me")).user || null;
const list = async () => (await apiFetch("/api/entities/TeamMember?sort=order&limit=200")).items || [];

export async function listTeamMembers() { return list(); }
export async function saveTeamMember(arg) {
  const user = await me();
  if (!user?.admin) throw new Error("Administrator permission required.");
  const { id, ...fields } = dataOf(arg);
  if (id) return (await apiFetch("/api/entities/TeamMember/" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify(fields) })).item;
  if (fields.order === undefined) fields.order = Math.max(0, ...(await list()).map((row) => Number(row.order) || 0)) + 1;
  return (await apiFetch("/api/entities/TeamMember", { method: "POST", body: JSON.stringify(fields) })).item;
}
export async function deleteTeamMember(arg) {
  const user = await me();
  if (!user?.admin) throw new Error("Administrator permission required.");
  const id = dataOf(arg).id;
  return apiFetch("/api/entities/TeamMember/" + encodeURIComponent(id), { method: "DELETE" });
}
