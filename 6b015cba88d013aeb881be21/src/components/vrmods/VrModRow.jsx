import { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import VrModCard from "@/components/vrmods/VrModCard";

// A catalog row: heading, subtitle, View all and arrows, then the cards themselves.
export default function VrModRow({ title, subtitle, games, onViewAll }) {
  const scroller = useRef(null);

  const nudge = (direction) => {
    const node = scroller.current;
    if (!node) return;
    node.scrollBy({ left: direction * Math.max(280, node.clientWidth * 0.8), behavior: "smooth" });
  };

  if (!games.length) return null;

  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onViewAll}
            className="text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            View all →
          </button>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => nudge(-1)}
              aria-label={`Scroll ${title} left`}
              className="grid h-8 w-8 place-items-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => nudge(1)}
              aria-label={`Scroll ${title} right`}
              className="grid h-8 w-8 place-items-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:text-foreground"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scroller}
        className="mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {games.map((game) => (
          <div key={game.key} className="w-[220px] shrink-0 snap-start sm:w-[240px]">
            <VrModCard game={game} />
          </div>
        ))}
      </div>
    </section>
  );
}