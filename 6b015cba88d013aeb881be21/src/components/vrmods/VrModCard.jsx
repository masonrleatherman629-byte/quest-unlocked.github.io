import { Link } from "@tanstack/react-router";
import { Image } from "@/components/ui/image";
import { cn } from "@/lib/utils";

const QUALITY_CLASS = {
  "Native-like": "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  Excellent: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  Playable: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  Experimental: "border-orange-500/40 bg-orange-500/15 text-orange-300",
  Broken: "border-red-500/40 bg-red-500/15 text-red-300",
};

const initials = (title = "") =>
  title
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();

// One card per game: the price, the quality label and how many VR options it has.
// The whole card opens the page for its best option.
export default function VrModCard({ game }) {
  const { title, developer, price, cover_url: cover, options, best } = game;
  const extra = options.length - 1;
  const target = best?.id;

  return (
    <Link
      to={target ? "/vr-mods/$modId" : "/vr-mods"}
      params={target ? { modId: target } : {}}
      className="group flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-primary/50"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-secondary">
        {cover ? (
          <Image
            src={cover}
            alt={`${title} artwork`}
            className="h-full w-full object-cover"
            fittingType="fill"
          />
        ) : (
          <div className="grid h-full w-full place-items-center bg-gradient-to-br from-primary/25 via-card to-secondary">
            <span className="font-heading text-2xl font-semibold tracking-tight text-foreground/60">
              {initials(title)}
            </span>
          </div>
        )}
        {price && (
          <span className="absolute left-2 top-2 rounded-md bg-emerald-500 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-950">
            {price}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex flex-wrap gap-1">
          {best?.sixdof && (
            <span className="rounded-md border border-border bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              6DOF
            </span>
          )}
          <span
            className={cn(
              "rounded-md border px-1.5 py-0.5 text-[10px] font-medium",
              QUALITY_CLASS[best?.quality] || "border-border bg-secondary text-muted-foreground"
            )}
          >
            {best?.quality}
          </span>
        </div>

        <h3 className="font-heading text-sm font-semibold leading-tight text-foreground group-hover:text-primary">
          {title}
        </h3>
        <p className="text-xs text-muted-foreground">
          {[developer, `${options.length} PCVR ${options.length === 1 ? "option" : "options"}`]
            .filter(Boolean)
            .join(" · ")}
        </p>

        <div className="mt-auto flex items-center gap-1 pt-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-1 text-[11px] text-foreground">
            {best?.mod_type}
          </span>
          {extra > 0 && (
            <span className="rounded-md bg-secondary px-2 py-1 text-[11px] text-muted-foreground">
              +{extra}
            </span>
          )}
          <span className="ml-auto font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            PCVR
          </span>
        </div>
      </div>
    </Link>
  );
}