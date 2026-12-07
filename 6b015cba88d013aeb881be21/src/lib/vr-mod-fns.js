const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { callerIdentity } from "@/lib/server-fns";
import { normalizeMirrorUrl } from "@/lib/mirror-links";
import {
  INSTALLS,
  MOD_TYPES,
  MOTION_CONTROLS,
  PLAYERS,
  QUALITIES,
  STATUSES,
} from "@/lib/vr-mods";

// The public catalog, newest first: only entries the team has approved. Records
// saved before approval existed carry no flag, so they count as approved.
export const listVrMods = createServerFn({ method: "GET" }).handler(async ({ context }) => {
  const page = await context.getBase44().entities.VrMod.list({ sort: "-created_date", limit: 300 });
  return page.items.filter((mod) => mod.approved !== false);
});

// Everything, waiting for review included, so Manage can approve or reject.
export const listVrModsForAdmin = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    if (context.user?.role !== "admin") return [];
    const page = await context.getBase44().entities.VrMod.list({ sort: "-created_date", limit: 300 });
    return page.items;
  });

// One mod's full page. Nullish fields accept the null the form sends for empty inputs.
const VrModFields = z.object({
  title: z.string().min(1).max(120),
  developer: z.string().max(120).nullish(),
  price: z.string().max(20).nullish(),
  cover_url: z.string().max(2000).nullish(),
  mod_title: z.string().min(1).max(140),
  mod_creator: z.string().max(120).nullish(),
  mod_description: z.string().max(2000).nullish(),
  mod_url: z.string().max(2000).nullish(),
  mirrors: z
    .array(
      z.object({
        label: z.string().max(40).nullish(),
        url: z.string().min(4).max(2000).transform(normalizeMirrorUrl),
      })
    )
    .max(10)
    .nullish(),
  mod_type: z.enum(MOD_TYPES).nullish(),
  quality: z.enum(QUALITIES).nullish(),
  motion_controls: z.enum(MOTION_CONTROLS).nullish(),
  install: z.enum(INSTALLS).nullish(),
  status: z.enum(STATUSES).nullish(),
  players: z.enum(PLAYERS).nullish(),
  genres: z.array(z.string().max(40)).max(8).nullish(),
  sixdof: z.boolean().nullish(),
  mod_release_date: z.string().max(20).nullish(),
});

// Any signed-in member can submit a VR option, but it waits for review: only a
// team member's own entry goes straight into the catalog.
export const createVrMod = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(VrModFields)
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const author = await callerIdentity(base44, context.user);
    return db.entities.VrMod.create({
      ...data,
      submitter_name: author.name,
      approved: context.user.role === "admin",
    });
  });

// Approving puts a submitted entry in the catalog.
export const approveVrMod = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1) }))
  .handler(({ data, context }) => {
    if (context.user.role !== "admin") {
      throw Object.assign(new Error("Forbidden"), { status: 403 });
    }
    return context.getBase44().entities.VrMod.update(data.id, { approved: true });
  });

// Editing an existing entry from Manage: admin only, so a member's submission
// keeps the labels they gave it.
export const updateVrMod = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(VrModFields.partial().extend({ id: z.string().min(1) }))
  .handler(({ data: { id, ...patch }, context }) => {
    if (context.user.role !== "admin") {
      throw Object.assign(new Error("Forbidden"), { status: 403 });
    }
    return context.getBase44().entities.VrMod.update(id, patch);
  });

export const deleteVrMod = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1) }))
  .handler(({ data, context }) => context.getBase44().entities.VrMod.delete(data.id));

// One entry by id, for its own page. A missing or hidden record reads as null so
// the route can show not-found.
export const getVrMod = createServerFn({ method: "GET" })
  .validator(z.object({ id: z.string().min(1) }))
  .handler(({ data, context }) =>
    context
      .getBase44()
      .entities.VrMod.get(data.id)
      .catch((error) => {
        if (error?.status === 404) return null;
        throw error;
      })
  );

// The other VR options for the same game, to list beside the one a visitor opened.
export const listVrModsForGame = createServerFn({ method: "GET" })
  .validator(z.object({ title: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const page = await context.getBase44().entities.VrMod.list({ sort: "-created_date", limit: 300 });
    const key = (value) => (value || "").trim().toLowerCase();
    const target = key(data.title);
    return page.items.filter((mod) => mod.approved !== false && key(mod.title) === target);
  });