const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";

const TeamMemberFields = z.object({
  name: z.string().min(1).max(80),
  role: z.enum(["Admin", "Helper", "Tester"]),
  text: z.string().max(300).optional(),
  avatar_url: z.string().max(2000).optional(),
  order: z.number().min(0).max(999).optional(),
});

const requireAdmin = (context) => {
  if (context.user?.role !== "admin") {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }
};

// The team page is public: everyone can read who runs the place.
export const listTeamMembers = createServerFn({ method: "GET" }).handler(async ({ context }) => {
  const page = await context.getBase44().entities.TeamMember.list({ sort: "order", limit: 100 });
  return page.items;
});

// One call saves a new person or the edit of an existing one.
export const saveTeamMember = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(TeamMemberFields.extend({ id: z.string().optional() }))
  .handler(async ({ data, context }) => {
    requireAdmin(context);
    const base44 = context.getBase44();
    const { id, ...fields } = data;
    if (id) return db.entities.TeamMember.update(id, fields);
    if (fields.order === undefined) {
      const page = await db.entities.TeamMember.list({ sort: "-order", limit: 1 });
      fields.order = (page.items[0]?.order ?? 0) + 1;
    }
    return db.entities.TeamMember.create(fields);
  });

export const deleteTeamMember = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ id: z.string().min(1) }))
  .handler(({ data, context }) => {
    requireAdmin(context);
    return context.getBase44().entities.TeamMember.delete(data.id);
  });