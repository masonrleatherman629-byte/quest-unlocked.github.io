// Site appearance presets. Each preset only swaps CSS variables, so every page
// picks the change up without any component knowing about it.
export const ACCENTS = [
  { id: "violet", label: "Violet", primary: "255 92% 76%" },
  { id: "indigo", label: "Indigo", primary: "235 86% 72%" },
  { id: "sky", label: "Sky", primary: "199 89% 58%" },
  { id: "mint", label: "Mint", primary: "158 84% 52%" },
  { id: "rose", label: "Rose", primary: "348 83% 60%" },
  { id: "amber", label: "Amber", primary: "26 96% 58%" },
];

export const SURFACES = [
  {
    id: "navy",
    label: "Navy",
    vars: {
      "--background": "222 47% 11%",
      "--card": "217 33% 17%",
      "--popover": "219 40% 14%",
      "--secondary": "217 33% 22%",
      "--muted": "217 30% 20%",
      "--border": "215 28% 26%",
      "--input": "215 28% 26%",
    },
  },
  {
    id: "ink",
    label: "Ink",
    vars: {
      "--background": "240 22% 3%",
      "--card": "240 18% 7%",
      "--popover": "240 20% 6%",
      "--secondary": "240 16% 12%",
      "--muted": "240 16% 11%",
      "--border": "240 16% 15%",
      "--input": "240 16% 15%",
    },
  },
  {
    id: "slate",
    label: "Slate",
    vars: {
      "--background": "215 16% 7%",
      "--card": "215 14% 11%",
      "--popover": "215 15% 10%",
      "--secondary": "215 12% 17%",
      "--muted": "215 12% 16%",
      "--border": "215 12% 20%",
      "--input": "215 12% 20%",
    },
  },
  {
    id: "warm",
    label: "Warm",
    vars: {
      "--background": "25 14% 5%",
      "--card": "25 12% 9%",
      "--popover": "25 13% 8%",
      "--secondary": "25 10% 15%",
      "--muted": "25 10% 14%",
      "--border": "25 10% 18%",
      "--input": "25 10% 18%",
    },
  },
];

export const RADII = [
  { id: "soft", label: "Soft", value: "0.75rem" },
  { id: "sharp", label: "Sharp", value: "0.25rem" },
  { id: "round", label: "Round", value: "1.25rem" },
];

export const DEFAULT_THEME = { accent: "violet", surface: "navy", radius: "soft" };
export const THEME_KEY = "quest-unlocked-theme";
export const THEME_EVENT = "quest-unlocked-theme-change";

export const applyTheme = (theme) => {
  if (typeof document === "undefined") return;
  const accent = ACCENTS.find((item) => item.id === theme.accent) ?? ACCENTS[0];
  const surface = SURFACES.find((item) => item.id === theme.surface) ?? SURFACES[0];
  const radius = RADII.find((item) => item.id === theme.radius) ?? RADII[0];
  const root = document.documentElement;
  root.style.setProperty("--primary", accent.primary);
  root.style.setProperty("--ring", accent.primary);
  root.style.setProperty("--sidebar-primary", accent.primary);
  root.style.setProperty("--chart-1", accent.primary);
  for (const [name, value] of Object.entries(surface.vars)) root.style.setProperty(name, value);
  root.style.setProperty("--radius", radius.value);
};

export const readTheme = () => {
  if (typeof window === "undefined") return DEFAULT_THEME;
  try {
    return { ...DEFAULT_THEME, ...JSON.parse(window.localStorage.getItem(THEME_KEY) || "{}") };
  } catch {
    return DEFAULT_THEME;
  }
};

export const saveTheme = (theme) => {
  window.localStorage.setItem(THEME_KEY, JSON.stringify(theme));
  applyTheme(theme);
  window.dispatchEvent(new Event(THEME_EVENT));
};