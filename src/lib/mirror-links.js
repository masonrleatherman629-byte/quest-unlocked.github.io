// File hosts hand out two kinds of link: a page anyone can download from, and a
// direct link that only works for the account that copied it. Only the page
// link is worth saving, so a pasted direct link is turned back into its page.
const HOST_LABELS = [
  [/(^|\.)gofile\.io$/i, "Gofile"],
  [/(^|\.)(buzzheavier\.com|bzzhr\.co)$/i, "BZZHR"],
  [/(^|\.)pixeldrain\.com$/i, "Pixeldrain"],
  [/(^|\.)mega\.nz$/i, "MEGA"],
  [/(^|\.)mediafire\.com$/i, "MediaFire"],
  [/(^|\.)1fichier\.com$/i, "1fichier"],
  [/(^|\.)dropbox\.com$/i, "Dropbox"],
  [/(^|\.)drive\.google\.com$/i, "Google Drive"],
];

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

export const mirrorHostLabel = (url) => {
  const host = hostOf(url);
  const match = HOST_LABELS.find(([pattern]) => pattern.test(host));
  return match ? match[1] : host || url;
};

// A Gofile direct link looks like …/download/web/<contentId>/<file>, whether it
// sits on gofile.io or a store host; the page form is gofile.io/d/<contentId>.
const gofileContentId = (segments) => {
  const at = segments.findIndex((part) => part === "download" || part === "d");
  if (at === -1) return "";
  const rest = segments.slice(at + 1).filter(Boolean);
  // Skip the "web"/"direct" mode word when it is there.
  const id = rest.length > 1 && /^(web|direct|guest)$/i.test(rest[0]) ? rest[1] : rest[0];
  return id && !/^(web|direct|guest)$/i.test(id) ? id : "";
};

export const normalizeMirrorUrl = (value) => {
  const typed = (value || "").trim();
  if (!typed) return "";
  const href = /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
  let url;
  try {
    url = new URL(href);
  } catch {
    return href;
  }
  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);

  if (/(^|\.)gofile\.io$/.test(host)) {
    // Already a page link: keep it exactly as pasted, including ?file=.
    if (segments[0] === "d" && segments[1]) return `https://gofile.io/d/${segments[1]}${url.search}`;
    const id = gofileContentId(segments);
    return id ? `https://gofile.io/d/${id}` : href;
  }

  if (/(^|\.)(buzzheavier\.com|bzzhr\.co)$/.test(host)) {
    const id = segments[0] === "download" ? segments[1] : segments[0];
    return id ? `https://buzzheavier.com/${id}` : href;
  }

  return href;
};