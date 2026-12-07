const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } };

// GitHub Pages serves the prerendered SPA shell; Cloudflare-only error reporting
// is intentionally excluded from this static build. Dynamic APIs live in the Worker.
import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";

const handler = createStartHandler((ctx) => defaultStreamHandler(ctx));

export default { fetch: handler };
