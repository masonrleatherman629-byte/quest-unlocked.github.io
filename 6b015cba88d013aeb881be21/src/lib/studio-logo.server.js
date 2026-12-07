const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

// A studio's logo comes from its own site: the name is resolved to a domain and
// the site's icon is copied into the app's storage, so the picture keeps loading
// even when the studio changes its site.

const LEGAL_WORDS =
  /\b(inc|llc|ltd|limited|gmbh|corp|corporation|co|company|pty|sp|z|o|oo|ou|sa|srl|bv|ab|oy)\b/gi;

const cleanName = (name) =>
  name
    .replace(/[,.]/g, " ")
    .replace(LEGAL_WORDS, " ")
    .replace(/\s+/g, " ")
    .trim();

const suggestDomain = async (query) => {
  try {
    const response = await fetch(
      `https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(query)}`
    );
    if (!response.ok) return "";
    const list = await response.json();
    return (Array.isArray(list) && list[0]?.domain) || "";
  } catch {
    return "";
  }
};

// The full studio name first, then the name without its legal suffix.
const studioDomain = async (name) => {
  const full = (name || "").trim();
  if (!full) return "";
  const direct = await suggestDomain(full);
  if (direct) return direct;
  const short = cleanName(full);
  return short && short.toLowerCase() !== full.toLowerCase() ? suggestDomain(short) : "";
};

const mirrorImage = async (base44, url, fileName) => {
  try {
    const response = await fetch(url);
    if (!response.ok) return "";
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength < 200) return "";
    const { file_url } = await db.asServiceRole.integrations.Core.UploadPublicFile({
      file: new File([bytes], fileName, {
        type: response.headers.get("content-type") || "image/png",
      }),
    });
    return file_url;
  } catch {
    return "";
  }
};

// The studio's site icon, stored in the app's own public storage. Two icon
// services are tried, because either one can miss a small studio's site.
export const fetchStudioLogo = async (base44, name) => {
  const domain = await studioDomain(name);
  if (!domain) return "";
  const sources = [
    `https://www.google.com/s2/favicons?domain=${domain}&sz=256`,
    `https://icon.horse/icon/${domain}`,
  ];
  for (const url of sources) {
    const logo = await mirrorImage(base44, url, `${domain}.png`);
    if (logo) return logo;
  }
  return "";
};

// Fills in the logo of a studio record that does not have one yet.
export const ensurePublisherLogo = async (base44, publisher) => {
  if (!publisher || publisher.logo_url) return publisher;
  const logo_url = await fetchStudioLogo(base44, publisher.name);
  if (!logo_url) return publisher;
  try {
    await db.asServiceRole.entities.Publisher.update(publisher.id, { logo_url });
  } catch {
    /* the logo stays unfilled rather than blocking the game being added */
  }
  return { ...publisher, logo_url };
};