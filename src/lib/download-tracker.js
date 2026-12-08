import { apiFetch } from "@/lib/api";

// Record a download through the Cloudflare API. Tracking is best-effort and
// must never interrupt the actual file download.
export const trackDownload = (game) => {
  if (!game?.id) return;
  apiFetch("/api/entities/Download", {
    method: "POST",
    body: JSON.stringify({ game_id: game.id, game_title: game.title || "" }),
  }).catch((error) => console.warn("Download tracking failed:", error));
};
