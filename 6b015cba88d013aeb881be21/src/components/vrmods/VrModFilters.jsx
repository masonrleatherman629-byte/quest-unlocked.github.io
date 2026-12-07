import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  MOD_TYPES,
  MOTION_CONTROLS,
  PLAYERS,
  QUALITIES,
  emptyFilters,
} from "@/lib/vr-mods";

const GROUPS = [
  { key: "mod_type", title: "VR mods", options: MOD_TYPES },
  { key: "quality", title: "Quality", options: QUALITIES },
  { key: "motion_controls", title: "Motion controls", options: MOTION_CONTROLS },
  { key: "players", title: "Players", options: PLAYERS },
];

// The catalog's sidebar: each box adds that value to the filter, nothing is
// picked until a box is ticked.
export default function VrModFilters({ filters, onChange }) {
  const toggle = (key, value) => {
    const current = filters[key] || [];
    onChange({
      ...filters,
      [key]: current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    });
  };

  const active = GROUPS.reduce((total, group) => total + (filters[group.key] || []).length, 0);

  return (
    <aside className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-sm font-semibold text-foreground">Filters</h2>
        {active > 0 && (
          <button
            type="button"
            onClick={() => onChange(emptyFilters())}
            className="text-xs text-primary hover:underline"
          >
            Clear
          </button>
        )}
      </div>

      {GROUPS.map((group) => (
        <div key={group.key} className="mt-5 first:mt-4">
          <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            {group.title}
          </h3>
          <ul className="mt-2 space-y-1.5">
            {group.options.map((option) => {
              const id = `${group.key}-${option.replace(/\s+/g, "-").toLowerCase()}`;
              return (
                <li key={option} className="flex items-center gap-2">
                  <Checkbox
                    id={id}
                    checked={(filters[group.key] || []).includes(option)}
                    onCheckedChange={() => toggle(group.key, option)}
                  />
                  <Label htmlFor={id} className="cursor-pointer text-xs font-normal text-foreground/80">
                    {option}
                  </Label>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </aside>
  );
}