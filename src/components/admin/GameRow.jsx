import { Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Image } from "@/components/ui/image";
import { cn } from "@/lib/utils";

const STATUS_VARIANT = {
  Ready: "default",
  "Not in library": "secondary",
  Draft: "secondary",
  Archived: "outline",
};

export default function GameRow({
  game,
  selected,
  onToggleSelect,
  onDelete,
  onEdit,
}) {
  const details = [game.developer, game.version && `build ${game.version}`, game.size_label]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-3 border-b border-border/70 px-4 py-3 last:border-b-0",
        selected && "bg-primary/5"
      )}
    >
      <Checkbox
        checked={selected}
        onCheckedChange={() => onToggleSelect(game.id)}
        aria-label={`Select ${game.title}`}
      />

      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-border bg-muted">
        {game.image_url ? (
          <Image src={game.image_url} alt="" className="h-full w-full" />
        ) : null}
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate font-heading text-sm font-medium text-foreground">{game.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {details || "No build details yet"}
        </p>
      </div>

      <div className="flex items-center gap-2">
        <Badge
          variant={STATUS_VARIANT[game.status] || "secondary"}
          className="text-[10px] uppercase tracking-wider"
        >
          {game.status || "Draft"}
        </Badge>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onEdit(game)}
          aria-label={`Edit ${game.title}`}
        >
          <Pencil className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onDelete(game)}
          aria-label={`Delete ${game.title}`}
        >
          <Trash2 className="h-4 w-4 text-destructive" />
        </Button>
      </div>
    </div>
  );
}