// The library's sort orders. "Added" keeps the order the server sent (newest first).
const releaseTime = (game) => (game.release_date ? Date.parse(game.release_date) : null);

const byRelease = (a, b) => {
  const aTime = releaseTime(a);
  const bTime = releaseTime(b);
  if (aTime === null && bTime === null) return 0;
  if (aTime === null) return 1;
  if (bTime === null) return -1;
  return aTime - bTime;
};

const byTitle = (a, b) => a.title.localeCompare(b.title);

const byGenre = (a, b) => (a.genres?.[0] || "").localeCompare(b.genres?.[0] || "") || byTitle(a, b);

export const SORT_OPTIONS = ["Added", "Newest", "Oldest", "A–Z", "Genre"];

// The popularity panel: "All Games" is the default order, the rest rank by how
// often a build was downloaded (counts come from the Download records).
export const POPULARITY_OPTIONS = [
  { label: "All Games", value: "Added" },
  { label: "Most Downloaded (All Time)", value: "Most downloaded (all time)" },
  { label: "Most Downloaded (Last 30 Days)", value: "Most downloaded (30 days)" },
  { label: "Most Downloaded (Last 7 Days)", value: "Most downloaded (7 days)" },
];

const downloadSorts = {
  "Most downloaded (all time)": "all",
  "Most downloaded (30 days)": "month",
  "Most downloaded (7 days)": "week",
};

export const sortGames = (games, sort, downloads) => {
  const list = [...games];
  const window = downloadSorts[sort];
  if (window) {
    const count = (game) => downloads?.[window]?.[game.id] ?? 0;
    return list.sort((a, b) => count(b) - count(a) || byTitle(a, b));
  }
  if (sort === "Newest") return list.sort((a, b) => byRelease(b, a));
  if (sort === "Oldest") return list.sort(byRelease);
  if (sort === "A–Z") return list.sort(byTitle);
  if (sort === "Genre") return list.sort(byGenre);
  return list;
};