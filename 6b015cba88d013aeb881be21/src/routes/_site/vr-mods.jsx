import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Image } from "@/components/ui/image";
import { Input } from "@/components/ui/input";
import VrModCard from "@/components/vrmods/VrModCard";
import VrModRow from "@/components/vrmods/VrModRow";
import VrModFilters from "@/components/vrmods/VrModFilters";
import VrModSubmitDialog from "@/components/vrmods/VrModSubmitDialog";
import { useAuth } from "@/lib/AuthContext";
import { listVrMods } from "@/lib/vr-mod-fns";
import { emptyFilters, groupByGame, matchesFilters } from "@/lib/vr-mods";

export const Route = createFileRoute("/_site/vr-mods")({
  loader: () => listVrMods(),
  head: () => ({
    meta: [
      { title: "VR Mods — Quest Unlocked" },
      {
        name: "description",
        content:
          "One sorted catalog of every way to play flat PC games in VR, with honest quality labels and install difficulty.",
      },
    ],
  }),
  component: VrModsPage,
});

// The catalog's genre rows. A row only renders when a mod carries its genre, so
// empty categories stay hidden. "recent" is the special newest-arrivals row.
const SECTIONS = [
  { key: "recent", title: "Recently added", subtitle: "The newest arrivals in the catalog." },
  { key: "First-person", title: "First-person", subtitle: "Already played through the eyes of the character, and the most natural fit for a headset." },
  { key: "Horror", title: "Horror", subtitle: "The genre VR changes most, for better and for worse." },
  { key: "Open world", title: "Open world", subtitle: "Big places worth standing inside at full scale." },
  { key: "Shooters", title: "Shooters", subtitle: "First-person shooters, where motion controls matter most." },
  { key: "Role-playing", title: "Role-playing", subtitle: "Long games to live in, from party RPGs to action RPGs." },
  { key: "Science fiction", title: "Science fiction", subtitle: "Ships, stations, and futures to look around in." },
  { key: "Fantasy", title: "Fantasy", subtitle: "Swords, magic, and worlds that never were." },
  { key: "Survival", title: "Survival", subtitle: "Scarcity and craft, with your hands in the world." },
  { key: "Stealth", title: "Stealth", subtitle: "Leaning around a corner stops being a figure of speech." },
  { key: "Immersive sims", title: "Immersive sims", subtitle: "Systems-heavy worlds that reward poking at everything." },
  { key: "Simulation", title: "Simulation", subtitle: "Cockpits, cabs, and control panels built for a seated headset." },
  { key: "Racing & driving", title: "Racing & driving", subtitle: "Seated, wheel-friendly, and among the most comfortable VR there is." },
  { key: "Souls-likes", title: "Souls-likes", subtitle: "Precise, punishing combat. Comfort settings matter here." },
  { key: "Exploration", title: "Exploration", subtitle: "Games about looking, which is what a headset is for." },
  { key: "Story-driven", title: "Story-driven", subtitle: "Written games where presence does the heavy lifting." },
  { key: "Strategy", title: "Strategy", subtitle: "Boards and battlefields seen from above, like a table you can lean over." },
  { key: "Sports", title: "Sports", subtitle: "Swings, throws and stances that want a tracked controller." },
  { key: "Flight", title: "Flight", subtitle: "Seated, instrument-heavy, and unmatched for a sense of altitude." },
  { key: "War", title: "War", subtitle: "Battlefields at one-to-one scale, where the noise is the point." },
  { key: "Mystery", title: "Mystery", subtitle: "Looking closely at things, which a headset makes literal." },
  { key: "Building & crafting", title: "Building & crafting", subtitle: "Placing things by hand, at the scale you built them." },
  { key: "Westerns", title: "Westerns", subtitle: "Dust, horses and long horizons." },
  { key: "Point and click", title: "Point and click", subtitle: "Cursor-driven and unhurried. A comfortable place to start." },
  { key: "Visual novels", title: "Visual novels", subtitle: "Read in a headset, where nothing else competes for your attention." },
  { key: "Metroidvanias", title: "Metroidvanias", subtitle: "Maps worth learning by heart, usually behind a side-on camera." },
  { key: "Fighting", title: "Fighting", subtitle: "Close quarters and mostly side-on, so expect to watch rather than throw hands." },
  { key: "Medieval", title: "Medieval", subtitle: "Castles, keeps and siege lines to stand under." },
  { key: "Third-person", title: "Third-person", subtitle: "Played over the shoulder. Expect a camera to manage rather than a viewpoint to inhabit." },
  { key: "Anime", title: "Anime", subtitle: "Stylized art, which holds up at close range better than photorealism does." },
  { key: "Retro", title: "Retro", subtitle: "Older and smaller games, which is also what runs best in a headset." },
  { key: "Hack and slash", title: "Hack and slash", subtitle: "Crowds of enemies and fast swings. Check the comfort settings first." },
  { key: "Roguelikes", title: "Roguelikes", subtitle: "Short runs worth repeating, which suits how long a headset stays on." },
];

function VrModsPage() {
  const mods = Route.useLoaderData();
  const { isAuthenticated, navigateToLogin } = useAuth();
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState(null);
  const [filters, setFilters] = useState(emptyFilters());
  const [submitOpen, setSubmitOpen] = useState(false);

  const games = groupByGame(mods);

  const toCatalog = (section) => {
    setGenre(section === "recent" ? null : section);
    document.getElementById("vr-catalog")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const sectionGames = (section) =>
    section.key === "recent"
      ? games.slice(0, 8)
      : games.filter((game) =>
          game.options.some((mod) => (mod.genres || []).includes(section.key))
        );

  const term = query.trim().toLowerCase();
  const visible = mods.filter(
    (mod) =>
      matchesFilters(mod, filters) &&
      (!genre || (mod.genres || []).includes(genre)) &&
      (!term ||
        [mod.title, mod.mod_title, mod.mod_creator, mod.developer]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(term))
  );
  const catalog = groupByGame(visible);

  const openSubmit = () => {
    if (!isAuthenticated) {
      navigateToLogin();
      return;
    }
    setSubmitOpen(true);
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10">
      <section className="relative overflow-hidden rounded-2xl border border-border bg-background px-5 py-12 text-center">
        {/* A dimmed, drifting wall of the catalog's own artwork behind the hero. */}
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="hero-drift absolute -inset-12 grid grid-cols-4 gap-3 opacity-25 blur-[3px] sm:grid-cols-6">
            {Array.from({ length: 24 }).map((_, index) => {
              const game = games[index % Math.max(games.length, 1)];
              return (
                <div
                  key={index}
                  className="aspect-[4/3] rounded-lg bg-gradient-to-br from-primary/40 via-secondary to-background"
                >
                  {game?.cover_url ? (
                    <Image
                      src={game.cover_url}
                      alt=""
                      className="h-full w-full rounded-lg object-cover"
                      fittingType="fill"
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
          <div className="absolute inset-0 bg-gradient-to-b from-background/70 via-background/85 to-background" />
        </div>

        <div className="relative z-10">
        <span className="inline-flex items-center rounded-full border border-border bg-background/70 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          {games.length} games · {mods.length} VR mods cataloged
        </span>
        <h1 className="mx-auto mt-5 max-w-2xl font-heading text-3xl font-semibold leading-tight tracking-tight text-foreground sm:text-4xl">
          Every way to play flat PC games in VR
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-sm text-muted-foreground sm:text-base">
          One canonical, well-sorted database of VR mods and conversions, with honest quality labels
          and freshness dates instead of stale spreadsheets and buried Discord threads.
        </p>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            document.getElementById("vr-catalog")?.scrollIntoView({ behavior: "smooth" });
          }}
          className="mx-auto mt-6 flex w-full max-w-xl items-center gap-2 rounded-xl border border-border bg-card p-1.5"
        >
          <Search className="ml-2 h-4 w-4 shrink-0 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search a game, mod, or creator…"
            className="border-0 bg-transparent shadow-none focus-visible:ring-0"
            aria-label="Search VR mods"
          />
          <Button type="submit" size="sm">
            Search
          </Button>
        </form>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <Button
            variant="secondary"
            onClick={() => document.getElementById("vr-catalog")?.scrollIntoView({ behavior: "smooth" })}
          >
            Browse the catalog
          </Button>
          <Button variant="outline" onClick={openSubmit}>
            <Plus className="mr-2 h-4 w-4" />
            Submit a mod
          </Button>
        </div>
        </div>
      </section>

      {SECTIONS.map((section) => (
        <VrModRow
          key={section.key}
          title={section.title}
          subtitle={section.subtitle}
          games={sectionGames(section)}
          onViewAll={() => toCatalog(section.key)}
        />
      ))}

      <section id="vr-catalog" className="mt-12 scroll-mt-20">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground">
              {genre || "The catalog"}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {catalog.length} {catalog.length === 1 ? "game" : "games"} · {visible.length} VR{" "}
              {visible.length === 1 ? "option" : "options"}
            </p>
          </div>
          {(genre || term) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setGenre(null);
                setQuery("");
              }}
            >
              Clear search
            </Button>
          )}
        </div>

        <div className="mt-4 grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
          <VrModFilters filters={filters} onChange={setFilters} />

          <div>
            {catalog.length ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {catalog.map((game) => (
                  <VrModCard key={game.key} game={game} />
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-border bg-card px-4 py-16 text-center text-sm text-muted-foreground">
                Nothing matches those filters yet.
              </p>
            )}
          </div>
        </div>
      </section>

      <VrModSubmitDialog open={submitOpen} onOpenChange={setSubmitOpen} />
    </div>
  );
}