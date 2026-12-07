import { createFileRoute } from "@tanstack/react-router";
import LibraryHero from "@/components/games/LibraryHero";
import InviteBanner from "@/components/InviteBanner";
import LauncherCta from "@/components/launcher/LauncherCta";

export const Route = createFileRoute("/_site/")({
  loader: () => ({ games: [], bundles: [], downloads: {} }),
  head: () => ({
    meta: [
      { title: "Quest Unlocked — VR build library" },
      {
        name: "description",
        content: "A developer-published catalogue of Meta Quest VR builds, delivered as direct files.",
      },
    ],
  }),
  component: LibraryPage,
});

function LibraryPage() {
  return (
    <>
      <LibraryHero count={0} />
      <InviteBanner />
      <section className="mx-auto w-full max-w-6xl px-5 py-10">
        <div className="rounded-xl border border-border bg-card p-6 sm:p-8">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-primary">
            Static GitHub Pages edition
          </p>
          <h2 className="mt-3 font-heading text-2xl font-semibold text-foreground">
            The library is being moved to GitHub.
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            The public site is being rebuilt for static hosting. Game listings and download
            records have not been imported into this version yet. Sign-in, uploads, and admin
            editing are temporarily unavailable.
          </p>
          <p className="mt-4 text-sm text-muted-foreground">
            The Quest installation guide and community links will remain available as the
            static version is completed.
          </p>
        </div>
      </section>
      <section className="mx-auto w-full max-w-6xl px-5 pb-12">
        <LauncherCta />
      </section>
    </>
  );
}
