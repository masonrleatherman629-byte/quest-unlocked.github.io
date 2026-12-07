import { createStart } from "@tanstack/react-start";
import { authMiddleware, base44RequestMiddleware } from "@/lib/auth-middleware";

// GitHub Pages is a static host, so Cloudflare-specific server error reporting is
// intentionally excluded from the Pages build. The API remains on the separate Worker.
export const startInstance = createStart(() => ({
  requestMiddleware: [base44RequestMiddleware],
  functionMiddleware: [authMiddleware],
}));
