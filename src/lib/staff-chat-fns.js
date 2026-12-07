const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { callerIdentity } from "@/lib/server-fns";

// The team's own channel, so it stays with the manage area: admins only, both ways.
export const listStaffMessages = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    // A member who is not staff sees the admins-only screen, not an error page.
    if (context.user.role !== "admin") return [];
    const page = await context
      .getBase44()
      .entities.StaffMessage.list({ sort: "created_date", limit: 200 });
    return page.items;
  });

export const sendStaffMessage = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ body: z.string().min(1).max(2000) }))
  .handler(async ({ data, context }) => {
    if (context.user.role !== "admin") {
      throw Object.assign(new Error("Forbidden"), { status: 403 });
    }
    const base44 = context.getBase44();
    const author = await callerIdentity(base44, context.user);
    return db.entities.StaffMessage.create({
      body: data.body.trim(),
      author_name: author.name,
      author_avatar_url: author.avatar_url,
    });
  });