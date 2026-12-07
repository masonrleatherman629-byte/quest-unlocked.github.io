// GitHub Pages serves the prerendered SPA shell. Cloudflare-only error reporting
// is excluded from this static build; dynamic APIs live in the separate Worker.
import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";

const handler = createStartHandler((ctx) => defaultStreamHandler(ctx));

export default { fetch: handler };
