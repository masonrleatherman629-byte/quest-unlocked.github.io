import { apiFetch } from "@/lib/api";

const query = (options = {}) => {
  const params = new URLSearchParams();
  if (options.filter) params.set("filter", JSON.stringify(options.filter));
  if (options.sort) params.set("sort", options.sort);
  if (options.limit) params.set("limit", String(options.limit));
  return params.toString() ? "?" + params.toString() : "";
};

function entityClient(name) {
  const base = "/api/entities/" + name;
  return {
    list: async (options = {}) => apiFetch(base + query(options)),
    filter: async (filter = {}, options = {}) => apiFetch(base + query({ ...options, filter })),
    get: async (id) => (await apiFetch(base + "/" + encodeURIComponent(id))).item,
    create: async (fields) => (await apiFetch(base, { method: "POST", body: JSON.stringify(fields) })).item,
    update: async (id, fields) => (await apiFetch(base + "/" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify(fields) })).item,
    delete: async (id) => apiFetch(base + "/" + encodeURIComponent(id), { method: "DELETE" }),
    updateMany: async (filter, fields) => {
      const page = await apiFetch(base + query({ filter, limit: 500 }));
      return Promise.all((page.items || []).map((row) => apiFetch(base + "/" + encodeURIComponent(row.id), { method: "PUT", body: JSON.stringify(fields) })));
    },
    bulkUpdate: async (rows) => Promise.all(rows.map(({ id, ...fields }) => apiFetch(base + "/" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify(fields) }))),
    count: async (filter = {}) => (await apiFetch(base + query({ filter, limit: 500 }))).count || 0,
  };
}

const entities = new Proxy({}, { get: (_target, name) => entityClient(String(name)) });
const auth = {
  me: async () => (await apiFetch("/api/auth/me")).user || null,
  isAuthenticated: async () => Boolean((await auth.me())),
  logout: async () => apiFetch("/api/auth/logout", { method: "POST" }),
  redirectToLogin: () => window.location.assign((import.meta.env.VITE_API_BASE || "https://quest-unlocked-github-io.questunlocked-login.workers.dev") + "/api/auth/login"),
};

const db = {
  auth,
  entities,
  integrations: {
    Core: {
      UploadFile: async ({ file, category = "files" }) => {
        const form = new FormData();
        form.append("file", file);
        form.append("category", category);
        const result = await apiFetch("/api/uploads", { method: "POST", body: form });
        return { ...result, file_url: result.url };
      },
    },
  },
};

export const base44 = db;
export { db };
export default db;
