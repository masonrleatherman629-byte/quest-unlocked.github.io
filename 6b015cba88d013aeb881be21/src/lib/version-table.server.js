// Reading a build-history table from a listing page. Server only: the page is
// fetched here and reduced to the five columns the Versions table shows.
const stripTags = (html) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

// "Apr 26, 2025" and "2025-04-26" both land as YYYY-MM-DD.
const isoDate = (value) => {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const time = Date.parse(value);
  return Number.isNaN(time) ? value : new Date(time).toISOString().slice(0, 10);
};

const statusOf = (value) => {
  if (/archive/i.test(value)) return "In Archive";
  if (/release|latest|current|live/i.test(value)) return "Released";
  return "Outdated";
};

export const readVersionTable = (html) => {
  const tables = [...html.matchAll(/<table[\s\S]*?<\/table>/gi)].map((match) => match[0]);
  const table =
    tables.find((markup) => /version\s*name/i.test(markup)) || tables.find((markup) => /version/i.test(markup));
  if (!table) return [];

  const rows = [...table.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((match) => match[0]);
  const cellsOf = (row) =>
    [...row.matchAll(/<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)].map((match) => stripTags(match[1]));
  const [headerRow, ...bodyRows] = rows.map(cellsOf);
  if (!headerRow) return [];

  const header = headerRow.map((cell) => cell.toLowerCase());
  const column = (pattern, fallback) => {
    const index = header.findIndex((cell) => pattern.test(cell));
    return index === -1 ? fallback : index;
  };
  const nameAt = column(/version\s*name|^version$/, 0);
  const codeAt = column(/code/, 1);
  const sizeAt = column(/size/, 2);
  const dateAt = column(/date/, 3);
  const statusAt = column(/status/, 4);

  return bodyRows
    .map((cells) => ({
      version_name: (cells[nameAt] || "").trim(),
      version_code: (cells[codeAt] || "").trim(),
      size_label: (cells[sizeAt] || "").trim(),
      release_date: isoDate(cells[dateAt] || ""),
      status: statusOf(cells[statusAt] || ""),
      source: "Store",
    }))
    .filter((row) => row.version_name);
};