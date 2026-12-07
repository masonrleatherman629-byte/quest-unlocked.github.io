import { Download } from "lucide-react";
import { trackDownload } from "@/lib/download-tracker";
import { mirrorHostLabel } from "@/lib/mirror-links";

// The links hosted away from the site: Gofile, BuzzHeavier and friends. Each one
// is its own block with a clear button, and a click counts for the ranking.
export default function DownloadMirrors({ game }) {
  const mirrors = game?.mirrors || [];
  if (!mirrors.length) return null;

  return (
    <div className="mt-6">
      <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
        Download mirrors
      </h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {mirrors.map((mirror, index) => (
          <div
            key={`${mirror.url}-${index}`}
            className="rounded-xl border border-border bg-card p-4"
          >
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-primary">
              {mirror.label || mirrorHostLabel(mirror.url)}
            </p>
            <a
              href={mirror.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              onClick={() => trackDownload(game)}
              className="mt-2.5 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-primary/50 bg-primary/10 px-4 py-2.5 text-sm font-semibold uppercase tracking-wide text-foreground transition-colors hover:border-primary hover:bg-primary/20 hover:text-primary"
            >
              <Download className="h-4 w-4" />
              Download here
            </a>
          </div>
        ))}
      </div>
    </div>
  );
}