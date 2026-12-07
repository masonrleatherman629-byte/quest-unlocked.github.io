export const MOD_TYPES = [
  "UEVR profile",
  "UUVR",
  "REFramework",
  "Luke Ross R.E.A.L.",
  "Dedicated VR mod",
  "VorpX",
  "Depth3D",
  "Other",
];

export const QUALITIES = ["Native-like", "Excellent", "Playable", "Experimental", "Broken"];
export const MOTION_CONTROLS = [
  "Full motion controls",
  "Partial motion controls",
  "Gamepad only",
  "None",
];
export const INSTALLS = ["Easy install", "Moderate install", "Advanced install"];
export const STATUSES = ["Active", "Outdated", "Archived"];
export const PLAYERS = ["Multiplayer", "Single player", "Both"];

const RANK = { "Native-like": 0, Excellent: 1, Playable: 2, Experimental: 3, Broken: 4 };

// One card per game, carrying every VR option that game has. The card leads with
// the best option, and the count is what "2 PCVR options" means.
export const groupByGame = (mods) =>
  Object.values(
    mods.reduce((groups, mod) => {
      const key = (mod.title || "").trim().toLowerCase();
      if (!key) return groups;
      const group = groups[key] || {
        key,
        title: mod.title,
        developer: mod.developer || "",
        price: mod.price || "",
        cover_url: mod.cover_url || "",
        options: [],
      };
      group.options.push(mod);
      if (!group.cover_url && mod.cover_url) group.cover_url = mod.cover_url;
      groups[key] = group;
      return groups;
    }, {})
  ).map((group) => ({
    ...group,
    options: [...group.options].sort(
      (a, b) => (RANK[a.quality] ?? 9) - (RANK[b.quality] ?? 9)
    ),
    best: [...group.options].sort((a, b) => (RANK[a.quality] ?? 9) - (RANK[b.quality] ?? 9))[0],
  }));

const inList = (values, value) => !values.length || values.includes(value);

export const matchesFilters = (mod, filters) =>
  inList(filters.mod_type, mod.mod_type) &&
  inList(filters.quality, mod.quality) &&
  inList(filters.motion_controls, mod.motion_controls) &&
  inList(filters.players, mod.players);

export const emptyFilters = () => ({
  mod_type: [],
  quality: [],
  motion_controls: [],
  players: [],
});