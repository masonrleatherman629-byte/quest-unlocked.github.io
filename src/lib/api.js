const configuredApi = import.meta.env.VITE_API_BASE || "https://quest-unlocked-github-io.questunlocked-login.workers.dev";

export function apiUrl(path) {
  if (!configuredApi) {
    throw new Error("The Quest Unlocked API URL has not been configured. Set the VITE_API_BASE repository variable and rebuild the site.");
  }
  return configuredApi.replace(/\/$/, "") + path;
}

export async function apiFetch(path, options = {}) {
  const response = await fetch(apiUrl(path), {
    ...options,
    credentials: "include",
    headers: { ...(options.body instanceof FormData ? {} : { "content-type": "application/json" }), ...(options.headers || {}) },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "API request failed (" + response.status + ")");
  return result;
}
