import { useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import AdminOnly from "@/components/admin/AdminOnly";
import AdminTabs from "@/components/admin/AdminTabs";
import VrModDialog from "@/components/admin/VrModDialog";
import VrModReviewQueue from "@/components/admin/VrModReviewQueue";
import { approveVrMod, createVrMod, deleteVrMod, listVrModsForAdmin, updateVrMod } from "@/lib/vr-mod-fns";

export const Route = createFileRoute("/_authed/admin_/vr-mods")({
  loader: () => listVrModsForAdmin(),
  head: () => ({ meta: [{ title: "VR mods — Quest Unlocked" }] }),
  component: AdminVrModsPage,
});

function AdminVrModsPage() {
  const mods = Route.useLoaderData();
  const router = useRouter();
  const create = useServerFn(createVrMod);
  const update = useServerFn(updateVrMod);
  const remove = useServerFn(deleteVrMod);
  const approve = useServerFn(approveVrMod);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");

  const pending = mods.filter((mod) => mod.approved === false);
  const inCatalog = mods.filter((mod) => mod.approved !== false);

  const handleApprove = async (mod) => {
    setBusyId(mod.id);
    setError("");
    try {
      await approve({ data: { id: mod.id } });
      toast.success(`${mod.mod_title} is in the catalog now.`);
      await router.invalidate();
    } catch (err) {
      setError(err?.message || "That entry could not be approved.");
    } finally {
      setBusyId(null);
    }
  };

  const handleSave = async (values) => {
    const { id, ...payload } = values;
    if (id) {
      await update({ data: { id, ...payload } });
      toast.success(`${payload.mod_title} was updated.`);
    } else {
      await create({ data: payload });
      toast.success(`${payload.mod_title} was added to the catalog.`);
    }
    await router.invalidate();
  };

  const handleDelete = async (mod) => {
    const confirmed = window.confirm(`Remove ${mod.mod_title} for ${mod.title}?`);
    if (!confirmed) return;
    setBusyId(mod.id);
    setError("");
    try {
      await remove({ data: { id: mod.id } });
      await router.invalidate();
    } catch (err) {
      setError(err?.message || "That entry could not be removed.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdminOnly>
      <div className="mx-auto w-full max-w-4xl px-5 py-10">
        <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-primary">Manage</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-heading text-3xl font-semibold tracking-tight text-foreground">
              VR mods
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {inCatalog.length} {inCatalog.length === 1 ? "entry" : "entries"} in the catalog
              {pending.length ? ` · ${pending.length} waiting for review` : ""}
            </p>
          </div>
          <Button
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            <Plus className="mr-2 h-4 w-4" />
            Add a VR mod
          </Button>
        </div>

        <AdminTabs />

        {error && <p className="mt-4 text-sm text-destructive">{error}</p>}

        <VrModReviewQueue
          mods={pending}
          onApprove={handleApprove}
          onReject={handleDelete}
          busyId={busyId}
        />

        <div className="mt-6 overflow-hidden rounded-xl border border-border bg-card">
          {inCatalog.length ? (
            inCatalog.map((mod) => (
              <div
                key={mod.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-4 py-3 last:border-b-0"
              >
                <div className="min-w-0">
                  <p className="font-heading text-sm font-medium text-foreground">
                    {mod.mod_title}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                    {mod.title}
                    {mod.mod_creator ? ` · ${mod.mod_creator}` : ""}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {mod.quality && <Badge variant="secondary">{mod.quality}</Badge>}
                    {mod.status && <Badge variant="outline">{mod.status}</Badge>}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEditing(mod);
                      setOpen(true);
                    }}
                  >
                    <Pencil className="mr-1.5 h-3.5 w-3.5" />
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDelete(mod)}
                    disabled={busyId === mod.id}
                  >
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                    Delete
                  </Button>
                </div>
              </div>
            ))
          ) : (
            <p className="px-4 py-12 text-center text-sm text-muted-foreground">
              The catalog is empty. Add the first VR mod.
            </p>
          )}
        </div>

        <VrModDialog open={open} onOpenChange={setOpen} mod={editing} onSave={handleSave} />
      </div>
    </AdminOnly>
  );
}