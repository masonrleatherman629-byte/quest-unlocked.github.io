const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { announceSiteOnline } from "@/lib/discord.server";

const DEFAULT_MESSAGE =
  "We're upgrading the library. Browsing and downloads are paused for a short while — thanks for your patience.";

// Every visitor reads this to know whether the site is open, so the read is
// public; only an admin can switch it.
export const getSiteConfig = createServerFn({ method: "GET" }).handler(async ({ context }) => {
  const page = await context.getBase44().entities.SiteConfig.list({ limit: 1 });
  const config = page.items[0];
  return {
    maintenance: Boolean(config?.maintenance),
    message: config?.message || DEFAULT_MESSAGE,
    discord_url: config?.discord_url || "",
  };
});

// The invite link the site's Discord buttons use, editable from the admin panel.
export const setDiscordUrl = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ discord_url: z.string().max(300) }))
  .handler(async ({ data, context }) => {
    if (context.user.role !== "admin") {
      throw Object.assign(new Error("Forbidden"), { status: 403 });
    }
    const base44 = context.getBase44();
    const fields = { discord_url: data.discord_url.trim() };
    const page = await db.entities.SiteConfig.list({ limit: 1 });
    const existing = page.items[0];
    if (existing) return db.entities.SiteConfig.update(existing.id, fields);
    return db.entities.SiteConfig.create(fields);
  });

// One record holds the setting: saving replaces it in place.
export const setMaintenance = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ maintenance: z.boolean(), message: z.string().max(500).optional() }))
  .handler(async ({ data, context }) => {
    if (context.user.role !== "admin") {
      throw Object.assign(new Error("Forbidden"), { status: 403 });
    }
    const base44 = context.getBase44();
    const fields = { maintenance: data.maintenance, message: (data.message || "").trim() };
    const page = await db.entities.SiteConfig.list({ limit: 1 });
    const existing = page.items[0];
    const wasOn = Boolean(existing?.maintenance);
    const saved = existing
      ? await db.entities.SiteConfig.update(existing.id, fields)
      : await db.entities.SiteConfig.create(fields);

    // Coming back up is announced once, on the change itself, never on a
    // message-only save.
    if (wasOn && !fields.maintenance) {
      await db.entities.Update.create({
        title: "The library is back online",
        body: "Maintenance is finished — browsing and downloads are open again.",
        kind: "Note",
      }).catch(() => null);
      await announceSiteOnline(base44);
    }

    return saved;
  });