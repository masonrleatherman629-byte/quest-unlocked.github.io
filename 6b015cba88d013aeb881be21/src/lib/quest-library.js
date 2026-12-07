// What the Quest launcher remembers on this headset: which builds were
// downloaded here and which version they were.
const KEY = "moon-launcher:quest";

export const readInstalled = () => {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

export const writeInstalled = (installed) => {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(installed));
  } catch {
    /* the launcher keeps working even when the headset cannot save state */
  }
};

const segments = (version) =>
  (version || "0")
    .replace(/^v/i, "")
    .split(/[^\d]+/)
    .filter(Boolean)
    .map(Number);

// True when `candidate` is a later build than `current`.
export const isNewer = (candidate, current) => {
  const next = segments(candidate);
  const held = segments(current);
  for (let index = 0; index < Math.max(next.length, held.length); index += 1) {
    const a = next[index] || 0;
    const b = held[index] || 0;
    if (a !== b) return a > b;
  }
  return false;
};