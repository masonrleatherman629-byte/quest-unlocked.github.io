import { apiFetch } from "@/lib/api";
import { callerIdentity } from "@/lib/server-fns";

const dataOf = (arg) => arg?.data ?? arg ?? {};
const me = async () => (await apiFetch("/api/auth/me")).user || null;
export async function listStaffMessages() {
  const user = await me();
  if (!user?.admin) return [];
  return (await apiFetch("/api/entities/StaffMessage?sort=created_date&limit=200")).items || [];
}
export async function sendStaffMessage(arg) {
  const user = await me();
  if (!user?.admin) throw new Error("Administrator permission required.");
  const author = await callerIdentity(null, user);
  return (await apiFetch("/api/entities/StaffMessage", {
    method: "POST",
    body: JSON.stringify({ body: dataOf(arg).body.trim(), author_name: author.name, author_avatar_url: author.avatar_url }),
  })).item;
}
