import { Check, Clock, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

// Submitted VR options wait here until a team member approves or rejects them.
export default function VrModReviewQueue({ mods, onApprove, onReject, busyId }) {
  if (!mods.length) return null;

  return (
    <section className="mt-6 rounded-xl border border-accent/40 bg-accent/5 p-4">
      <h2 className="flex items-center gap-2 font-heading text-sm font-semibold text-foreground">
        <Clock className="h-4 w-4 text-accent" />
        Waiting for review ({mods.length})
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        These were submitted by members and are not in the catalog yet.
      </p>
      <ul className="mt-3 space-y-2">
        {mods.map((mod) => (
          <li
            key={mod.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2.5"
          >
            <div className="min-w-0">
              <p className="font-heading text-sm font-medium text-foreground">{mod.mod_title}</p>
              <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                {mod.title}
                {mod.submitter_name ? ` · ${mod.submitter_name}` : ""}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {mod.quality && <Badge variant="secondary">{mod.quality}</Badge>}
                {mod.mod_type && <Badge variant="outline">{mod.mod_type}</Badge>}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Button size="sm" onClick={() => onApprove(mod)} disabled={busyId === mod.id}>
                <Check className="mr-1.5 h-3.5 w-3.5" />
                Approve
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onReject(mod)}
                disabled={busyId === mod.id}
              >
                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                Reject
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}