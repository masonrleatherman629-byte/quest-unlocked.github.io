import { createFileRoute } from "@tanstack/react-router";

// Store listings block other sites from loading their pictures directly, so the
// cover and screenshots are served through here instead. Only the store's own
// image hosts are allowed, and only images come back.
const ALLOWED_HOSTS = [
  /(^|\.)queststoredb\.com$/,
  /(^|\.)fbcdn\.net$/,
  /(^|\.)oculuscdn\.com$/,
  /(^|\.)meta\.com$/,
];

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

export const Route = createFileRoute("/api/store-image")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const target = new URL(request.url).searchParams.get("url") || "";
        let parsed;
        try {
          parsed = new URL(target);
        } catch {
          return new Response("Bad url", { status: 400 });
        }
        if (parsed.protocol !== "https:" || !ALLOWED_HOSTS.some((rule) => rule.test(parsed.hostname))) {
          return new Response("Not allowed", { status: 400 });
        }
        const upstream = await fetch(parsed.toString(), {
          headers: { "user-agent": UA, accept: "image/*" },
        });
        if (!upstream.ok) return new Response("Upstream error", { status: 502 });
        const type = upstream.headers.get("content-type") || "";
        if (!type.startsWith("image/")) return new Response("Not an image", { status: 400 });
        return new Response(upstream.body, {
          headers: {
            "content-type": type,
            "cache-control": "public, max-age=86400, s-maxage=604800",
          },
        });
      },
    },
  },
});