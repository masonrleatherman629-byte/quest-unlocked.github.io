import { Gauge } from "lucide-react";
import UserAvatar from "@/components/profile/UserAvatar";

const HEADSET_ORDER = { "Quest 3": 0, "Quest 3S": 1, "Quest 2": 2, "Quest Pro": 3 };

// Shows every community benchmark recorded for the game on this page, sorted by
// headset. Hidden entirely when nobody has recorded one yet.
export default function GameBenchmarks({ benchmarks = [] }) {
  if (!benchmarks.length) return null;
  const rows = [...benchmarks].sort(
    (a, b) => (HEADSET_ORDER[a.headset] ?? 9) - (HEADSET_ORDER[b.headset] ?? 9)
  );

  return (
    <div className="mt-8 border-t border-border/70 pt-6">
      <h2 className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.22em] text-muted-foreground">
        <Gauge className="h-3.5 w-3.5" />
        Community benchmarks
      </h2>
      <div className="mt-4 overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-card/60 text-left">
            <tr>
              <th className="px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                Headset
              </th>
              <th className="px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                Preset
              </th>
              <th className="px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                Avg FPS
              </th>
              <th className="px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                1% low
              </th>
              <th className="px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                By
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-border/60">
                <td className="px-3 py-2 text-foreground">{row.headset}</td>
                <td className="px-3 py-2 text-muted-foreground">{row.preset || "—"}</td>
                <td className="px-3 py-2 font-mono text-foreground">{row.fps_avg}</td>
                <td className="px-3 py-2 font-mono text-muted-foreground">{row.fps_low ?? "—"}</td>
                <td className="px-3 py-2">
                  {row.author_name ? (
                    <span className="flex items-center gap-1.5">
                      <UserAvatar
                        user={{ full_name: row.author_name, avatar_url: row.author_avatar_url }}
                        className="h-5 w-5"
                      />
                      <span className="text-xs text-muted-foreground">{row.author_name}</span>
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.some((row) => row.notes) && (
        <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
          {rows
            .filter((row) => row.notes)
            .map((row) => (
              <li key={row.id}>
                <span className="font-medium text-foreground">{row.headset}</span>: {row.notes}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}