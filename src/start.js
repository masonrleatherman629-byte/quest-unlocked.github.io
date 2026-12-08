import { createStart } from "@tanstack/react-start";

// Authentication and data access live in the Cloudflare Worker API. The
// GitHub Pages/Worker frontend is a static SPA and must not register the
// former Base44 request middleware.
export const startInstance = createStart(() => ({}));
