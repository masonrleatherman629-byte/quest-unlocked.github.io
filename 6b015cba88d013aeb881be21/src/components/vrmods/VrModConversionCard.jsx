import { Link } from "@tanstack/react-router";
import { Download, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Honest badge colors that read as a scale: green is good, amber/orange is
// middling, red is bad, purple is stale, gray is neutral.
const QUALITY_CLASS = {
  "Native-like": "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  Excellent: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  Playable: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  Experimental: "border-orange-500/40 bg-orange-500/15 text-orange-300",
  Broken: "border-red-500/40 bg-red-500/15 text-red-300",
};

const STATUS_CLASS = {
  Active: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  Outdated: "border-purple-500/40 bg-purple-500/15 text-purple-300",
  Archived: "border-border bg-secondary text-muted-foreground",
};

const INSTALL_CLASS = {
  "Easy install": "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  "Moderate install": "border-orange-500/40 bg-orange-500/15 text-orange-300",
  "Advanced install": "border-red-500/40 bg-red-500/15 text-red-300",
};

const hostLabel = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Mirror";
  }
};

// One VR conversion card: the mod type and platform across the top, the mod
// name and creator, honest labels, a one-line description, and the download.
// The card for the mod the visitor opened is highlighted and not a link.
export default function VrModConversionCard({ mod, active = false }) {
  const mirrors = mod.mirrors || [];
  const body = (
    <article
      className={cn(
        "flex h-full flex-col overflow-hidden rounded-xl border bg-card transition-colors",
        active ? "border-primary/70 ring-1 ring-primary/40" : "border-border hover:border-primary/40"
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2">
        <span className="rounded-md bg-secondary px-2 py-0.5 text-[11px] font-medium text-foreground">
          {mod.mod_type || "VR mod"}
        </span>
        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">PCVR</span>
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <h3 className="font-heading text-base font-semibold leading-tight text-foreground">{mod.mod_title}</h3>
        {mod.mod_creator && (
          <p className="text-xs text-muted-foreground">by {mod.mod_creator}</p>
        )}

        <div className="flex flex-wrap gap-1">
          {mod.quality && (
            <span className={cn("rounded-md border px-1.5 py-0.5 text-[10px] font-medium", QUALITY_CLASS[mod.quality])}>
              {mod.quality}
            </span>
          )}
          {mod.status && (
            <span className={cn("rounded-md border px-1.5 py-0.5 text-[10px] font-medium", STATUS_CLASS[mod.status])}>
              {mod.status}
            </span>
          )}
          {mod.install && (
            <span className={cn("rounded-md border px-1.5 py-0.5 text-[10px] font-medium", INSTALL_CLASS[mod.install])}>
              {mod.install}
            </span>
          )}
          {mod.sixdof && (
            <span className="rounded-md border border-border bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              6DOF
            </span>
          )}
        </div>

        {mod.mod_description && (
          <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">{mod.mod_description}</p>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
          {mod.mod_url ? (
            <Button asChild size="sm" variant="secondary">
              <a href={mod.mod_url} target="_blank" rel="noopener noreferrer nofollow">
                <Download className="mr-2 h-3.5 w-3.5" />
                Download
              </a>
            </Button>
          ) : (
            <span className="text-[11px] text-muted-foreground">No main link set</span>
          )}
          {mirrors.slice(0, 2).map((mirror, index) => (
            <a
              key={`${mirror.url}-${index}`}
              href={mirror.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
            >
              {mirror.label || hostLabel(mirror.url)}
              <ExternalLink className="h-3 w-3" />
            </a>
          ))}
        </div>
      </div>
    </article>
  );

  if (active) return body;
  return (
    <Link to="/vr-mods/$modId" params={{ modId: mod.id }} className="block h-full">
      {body}
    </Link>
  );
}