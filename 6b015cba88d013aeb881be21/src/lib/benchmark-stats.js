// Community results, folded per game and headset so a table cell reads
// "72 fps average, 61 fps 1% low, from 4 results".
export function summariseBenchmarks(benchmarks) {
  const table = new Map();

  for (const row of benchmarks || []) {
    if (typeof row.fps_avg !== "number" || !row.game_id || !row.headset) continue;
    const key = `${row.game_id}:${row.headset}`;
    const entry = table.get(key) || { count: 0, fps: 0, low: 0, lowCount: 0 };
    entry.count += 1;
    entry.fps += row.fps_avg;
    if (typeof row.fps_low === "number") {
      entry.low += row.fps_low;
      entry.lowCount += 1;
    }
    table.set(key, entry);
  }

  return (gameId, headset) => {
    const entry = table.get(`${gameId}:${headset}`);
    if (!entry) return null;
    return {
      count: entry.count,
      fps: Math.round(entry.fps / entry.count),
      low: entry.lowCount ? Math.round(entry.low / entry.lowCount) : null,
    };
  };
}

// Library titles worth showing in the tables: drafts and archives stay hidden.
export const publicGames = (games) =>
  (games || []).filter((game) => game.status !== "Draft" && game.status !== "Archived");