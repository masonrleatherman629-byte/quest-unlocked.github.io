import { useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { ListChecks, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import AdminOnly from "@/components/admin/AdminOnly";
import AdminTabs from "@/components/admin/AdminTabs";
import GameRow from "@/components/admin/GameRow";
import MaintenanceToggle from "@/components/admin/MaintenanceToggle";
import GameEditorDialog from "@/components/admin/GameEditorDialog";
import BulkEditDialog from "@/components/admin/BulkEditDialog";
import { toGamePayload } from "@/lib/game-payload";
import { createGame, deleteGame, listGames, listPublishers, updateGame } from "@/lib/server-fns";
import { getSiteConfig } from "@/lib/site-config-fns";

export const Route = createFileRoute("/_authed/admin")({
  loader: async () => {
    // Keep the admin screen usable when one API collection has a temporary
    // problem. Previously Promise.all rejected the entire route and hid the
    // page behind the generic "Something went wrong" boundary.
    const results = await Promise.allSettled([
      listGames(),
      listPublishers(),
      getSiteConfig(),
    ]);
    const [gamesResult, publishersResult, configResult] = results;
    const errors = results.flatMap((result, index) => result.status === "rejected"
      ? [{ section: ["Games", "Publishers", "Site settings"][index], message: result.reason?.message || "Request failed." }]
      : []);
    return {
      games: gamesResult.status === "fulfilled" ? gamesResult.value : [],
      publishers: publishersResult.status === "fulfilled" ? publishersResult.value : [],
      config: configResult.status === "fulfilled" ? configResult.value : { maintenance: false, message: "", discord_url: "" },
      loadErrors: errors,
    };
  },
  head: () => ({ meta: [{ title: "Manage library — Quest Unlocked" }] }),
  component: AdminPage,
});

function AdminPage() {
  const { games, publishers, config, loadErrors } = Route.useLoaderData();
  const router = useRouter();
  const create = createGame;
  const update = updateGame;
  const remove = deleteGame;

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  const toggleSelect = (id) =>
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  const selectedGames = games.filter((game) => selectedIds.includes(game.id));

  // Deleting the record takes the game page with it.
  const handleDelete = async (game) => {
    await remove({ data: { id: game.id } });
    toast.success(`${game.title} was removed from the library.`);
    await router.invalidate();
  };

  const handleSave = async (values) => {
    const payload = toGamePayload(values);

    if (values.id) {
      await update({ data: { id: values.id, ...payload } });
    } else {
      const { merged, game } = await create({ data: payload });
      if (merged) {
        toast.success(`${game.title} was already in the library, so its page was updated instead.`);
      }
    }
    await router.invalidate();
  };

  return (
    <AdminOnly>
      <div className="mx-auto w-full max-w-4xl px-5 py-10">
        <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-primary">Manage</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-heading text-3xl font-semibold tracking-tight text-foreground">Library builds</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {games.length} {games.length === 1 ? "title" : "titles"} · editing one build never changes another.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setBulkOpen(true)}>
              <ListChecks className="mr-2 h-4 w-4" />
              Bulk edit{selectedGames.length ? ` (${selectedGames.length})` : ""}
            </Button>
            <Button
              onClick={() => {
                setEditing(null);
                setOpen(true);
              }}
            >
              <Plus className="mr-2 h-4 w-4" />
              Add a game
            </Button>
          </div>
        </div>

        {loadErrors.length > 0 && (
          <div role="alert" className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-foreground">
            <p className="font-semibold">Some admin data could not be loaded.</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {loadErrors.map((item) => <li key={item.section}>{item.section}: {item.message}</li>)}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">Your saved database records have not been changed. Use Try again after the connection is restored.</p>
          </div>
        )}

        <MaintenanceToggle config={config} />

        <AdminTabs />

        <div className="mt-6 overflow-hidden rounded-xl border border-border bg-card">
          {games.length ? (
            games.map((game) => (
              <GameRow
                key={game.id}
                game={game}
                selected={selectedIds.includes(game.id)}
                onToggleSelect={toggleSelect}
                onDelete={handleDelete}
                onEdit={(target) => {
                  setEditing(target);
                  setOpen(true);
                }}
              />
            ))
          ) : (
            <p className="px-4 py-12 text-center text-sm text-muted-foreground">
              No builds yet. Add the first one.
            </p>
          )}
        </div>

        <GameEditorDialog
          open={open}
          onOpenChange={setOpen}
          game={editing}
          publishers={publishers}
          onSave={handleSave}
        />

        <BulkEditDialog
          open={bulkOpen}
          onOpenChange={setBulkOpen}
          games={selectedGames.length ? selectedGames : games}
          applyToAll={!selectedGames.length}
          onSaved={() => setSelectedIds([])}
        />
      </div>
    </AdminOnly>
  );
}