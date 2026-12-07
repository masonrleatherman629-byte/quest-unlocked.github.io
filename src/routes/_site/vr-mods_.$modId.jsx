import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Image } from "@/components/ui/image";
import VrModConversionCard from "@/components/vrmods/VrModConversionCard";
import { getVrMod, listVrModsForGame } from "@/lib/vr-mod-fns";

export const Route = createFileRoute("/_site/vr-mods_/$modId")({
  loader: async ({ params }) => {
    const current = await getVrMod({ data: { id: params.modId } });
    if (!current) throw notFound();
    const mods = await listVrModsForGame({ data: { title: current.title } });
    return { current, mods };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: `${loaderData?.current?.title || "VR mod"} — Quest Unlocked` },
      {
        name: "description",
        content:
          loaderData?.current?.mod_description?.slice(0, 155) ??
          "Every VR conversion for this flat PC game, with honest quality labels.",
      },
    ],
  }),
  component: VrModDetailPage,
});

const yearOf = (value) => {
  if (!value) return "";
  const match = String(value).match(/(\d{4})/);
  return match ? match[1] : "";
};

function VrModDetailPage() {
  const { current, mods } = Route.useLoaderData();
  const game = current;
  const meta = [
    game.developer,
    yearOf(game.mod_release_date || game.created_date),
    game.price,
  ].filter(Boolean);
  const genres = game.genres || [];

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10">
      {/* Breadcrumbs: Home / Mods / Game */}
      <nav className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Link to="/" className="transition-colors hover:text-foreground">
          Home
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <Link to="/vr-mods" className="transition-colors hover:text-foreground">
          Mods
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="truncate text-foreground">{game.title}</span>
      </nav>

      <Link
        to="/vr-mods"
        className="mt-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to VR mods
      </Link>

      {/* Game header: banner on the left, metadata on the right */}
      <div className="mt-4 flex flex-col gap-6 sm:flex-row">
        <div className="aspect-[4/3] w-full overflow-hidden rounded-xl border border-border bg-secondary sm:w-72 sm:shrink-0">
          {game.cover_url ? (
            <Image
              src={game.cover_url}
              alt={game.title}
              className="h-full w-full object-cover"
              fittingType="fill"
            />
          ) : (
            <div className="grid h-full w-full place-items-center bg-gradient-to-br from-primary/25 via-card to-secondary">
              <span className="font-heading text-xl font-semibold text-foreground/50">PCVR</span>
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <h1 className="font-heading text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            {game.title}
          </h1>
          {meta.length > 0 && (
            <p className="mt-2 text-sm text-muted-foreground">{meta.join(" · ")}</p>
          )}
          {genres.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {genres.map((genre) => (
                <Badge key={genre} variant="outline" className="text-muted-foreground">
                  {genre}
                </Badge>
              ))}
            </div>
          )}
          {game.mod_description && (
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              {game.mod_description}
            </p>
          )}
        </div>
      </div>

      {/* VR conversions: every mod for this game, the open one highlighted */}
      <section className="mt-10">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="font-heading text-xl font-semibold tracking-tight text-foreground">
              VR conversions ({mods.length})
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Every way to play {game.title} in a headset. Honest quality and install labels.
            </p>
          </div>
        </div>

        {mods.length ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {mods.map((mod) => (
              <VrModConversionCard key={mod.id} mod={mod} active={mod.id === current.id} />
            ))}
          </div>
        ) : (
          <p className="mt-4 rounded-xl border border-border bg-card px-4 py-12 text-center text-sm text-muted-foreground">
            No VR conversions are listed yet.
          </p>
        )}
      </section>
    </div>
  );
}