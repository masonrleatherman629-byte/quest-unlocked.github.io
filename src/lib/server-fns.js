import { apiFetch } from "@/lib/api";

// GitHub Pages and the Worker host a static SPA. These functions intentionally
// call the Worker API directly instead of TanStack server functions, which
// require a server runtime that GitHub Pages does not provide.
const dataOf = (arg) => arg?.data ?? arg ?? {};
const query = (options = {}) => {
  const params = new URLSearchParams();
  if (options.filter) params.set("filter", JSON.stringify(options.filter));
  if (options.sort) params.set("sort", options.sort);
  if (options.limit) params.set("limit", String(options.limit));
  const value = params.toString();
  return value ? "?" + value : "";
};
const list = async (name, options) => (await apiFetch("/api/entities/" + name + query(options))).items || [];
const get = async (name, id) => {
  try { return (await apiFetch("/api/entities/" + name + "/" + encodeURIComponent(id))).item || null; }
  catch (error) { if (/404|not found/i.test(error.message)) return null; throw error; }
};
const create = async (name, fields) => (await apiFetch("/api/entities/" + name, { method: "POST", body: JSON.stringify(fields) })).item;
const update = async (name, id, fields) => (await apiFetch("/api/entities/" + name + "/" + encodeURIComponent(id), { method: "PUT", body: JSON.stringify(fields) })).item;
const remove = (name, id) => apiFetch("/api/entities/" + name + "/" + encodeURIComponent(id), { method: "DELETE" });
const me = async () => (await apiFetch("/api/auth/me")).user || null;
const unwrapId = (arg) => dataOf(arg).id;
const requireAdmin = async () => {
  const user = await me();
  if (!user?.admin) throw new Error("Administrator permission required.");
  return user;
};
const requireUser = async () => {
  const user = await me();
  if (!user) throw new Error("Sign in to continue.");
  return user;
};

export async function listGames() { return list("Game", { sort: "-created_date", limit: 500 }); }
export async function getGame(arg) { return get("Game", unwrapId(arg)); }
export async function callerIdentity(_base44, user) {
  const record = user?.id ? await get("User", user.id) : null;
  return {
    name: record?.display_name || record?.discord_name || record?.full_name || user?.name || user?.email || "Member",
    avatar_url: record?.avatar_url || record?.discord_avatar_url || user?.avatar_url || "",
  };
}
const gameTitleKey = (value) => (value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

export async function createGame(arg) {
  const fields = { ...dataOf(arg) };
  delete fields.quiet;
  const user = await requireAdmin();
  const titleKey = gameTitleKey(fields.title);
  if (!titleKey) throw new Error("Enter a game title.");
  const existing = (await list("Game", { sort: "-created_date", limit: 500 }))
    .find((game) => gameTitleKey(game.title) === titleKey);
  const author = await callerIdentity(null, user);
  const patch = { ...fields, author_name: author.name, author_avatar_url: author.avatar_url };
  if (existing) {
    // Reposts update the existing page; blank fields never erase saved details.
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || value === null || value === "") delete patch[key];
    }
    for (const key of ["screenshots", "video_urls"]) {
      if (Array.isArray(patch[key]) && patch[key].length) {
        patch[key] = [...new Set([...(existing[key] || []), ...patch[key]])].slice(0, 12);
      } else {
        delete patch[key];
      }
    }
    const game = await update("Game", existing.id, patch);
    return { merged: true, game };
  }
  const game = await create("Game", patch);
  return { merged: false, game };
}
export async function updateGame(arg) {
  const { id, ...patch } = dataOf(arg);
  await requireAdmin();
  if (patch.developer && !patch.publisher_id) {
    const publishers = await list("Publisher", { sort: "name", limit: 300 });
    let publisher = publishers.find((p) => (p.name || "").trim().toLowerCase() === patch.developer.trim().toLowerCase());
    if (!publisher) publisher = await create("Publisher", { name: patch.developer.trim() });
    patch.publisher_id = publisher.id;
  }
  return update("Game", id, patch);
}
export async function deleteGame(arg) { await requireAdmin(); return remove("Game", unwrapId(arg)); }

export async function updateProfile(arg) {
  const user = await requireUser();
  const fields = dataOf(arg);
  return update("User", user.id, { display_name: fields.display_name, avatar_url: fields.avatar_url || "" });
}
export async function getMyDiscord() {
  const user = await requireUser();
  const config = await apiFetch("/api/discord/config");
  const connected = Boolean(user.discord_username || user.discord_name);
  return {
    available: Boolean(config.configured),
    connected,
    discord: connected ? {
      username: user.discord_username || "",
      name: user.discord_name || user.discord_username || "",
      avatar_url: user.discord_avatar_url || "",
    } : null,
  };
}

export async function listUpdates() { return list("Update", { sort: "-created_date", limit: 100 }); }
export async function createUpdate(arg) { await requireAdmin(); return create("Update", dataOf(arg)); }
export async function deleteUpdate(arg) { await requireAdmin(); return remove("Update", unwrapId(arg)); }

export async function listFavorites() { await requireUser(); return list("Favorite", { sort: "-created_date", limit: 200 }); }
export async function checkFavorite(arg) {
  await requireUser();
  return (await list("Favorite", { filter: { game_id: dataOf(arg).game_id }, limit: 100 })).find((row) => row.game_id === dataOf(arg).game_id) || null;
}
export async function toggleFavorite(arg) {
  await requireUser();
  const fields = dataOf(arg);
  const existing = fields.favorite_id ? await get("Favorite", fields.favorite_id) :
    (await list("Favorite", { filter: { game_id: fields.game_id }, limit: 100 })).find((row) => row.game_id === fields.game_id);
  if (existing) { await remove("Favorite", existing.id); return { favorited: false, id: null }; }
  const row = await create("Favorite", { game_id: fields.game_id, game_title: fields.game_title || "" });
  return { favorited: true, id: row.id };
}
export async function lookupQuestStore(arg) { await requireAdmin(); return apiFetch("/api/admin/quest-store/lookup", { method: "POST", body: JSON.stringify(dataOf(arg)) }); }
export async function lookupStoreLink(arg) { await requireAdmin(); return apiFetch("/api/admin/quest-store/import-link", { method: "POST", body: JSON.stringify(dataOf(arg)) }); }

export async function createGameRequest(arg) {
  const fields = dataOf(arg);
  const user = await me().catch(() => null);
  const author = user
    ? await callerIdentity(null, user)
    : { name: (fields.contact || "").trim() || "Guest", avatar_url: "" };
  return create("GameRequest", { ...fields, status: "New", requester_name: author.name, requester_avatar_url: author.avatar_url });
}
export async function listMyGameRequests() { await requireUser(); return list("GameRequest", { sort: "-created_date", limit: 100 }); }
export async function replyToGameRequest(arg) {
  const user = await requireUser();
  const fields = dataOf(arg);
  const request = await get("GameRequest", fields.id);
  if (!request) throw new Error("Request not found.");
  const author = await callerIdentity(null, user);
  const messages = [...(request.messages || []), { body: fields.body.trim(), author_name: author.name, author_avatar_url: author.avatar_url, author_role: user.admin ? "admin" : "user", sent_at: new Date().toISOString() }];
  return update("GameRequest", request.id, { messages });
}
export async function listGameRequests() { const user = await requireUser(); return user.admin ? list("GameRequest", { sort: "-created_date", limit: 200 }) : []; }
export async function setGameRequestStatus(arg) { await requireAdmin(); const { id, status } = dataOf(arg); return update("GameRequest", id, { status }); }
export async function deleteGameRequest(arg) { await requireAdmin(); return remove("GameRequest", unwrapId(arg)); }

export async function listComments(arg) { return list("Comment", { filter: { game_id: dataOf(arg).game_id }, sort: "-created_date", limit: 100 }); }
export async function createComment(arg) {
  const user = await requireUser();
  const fields = dataOf(arg);
  const author = await callerIdentity(null, user);
  return create("Comment", { ...fields, author_name: author.name, author_avatar_url: author.avatar_url });
}
export async function deleteComment(arg) { await requireUser(); return remove("Comment", unwrapId(arg)); }

export async function listPublishers() { return list("Publisher", { sort: "name", limit: 300 }); }
export async function getPublisher(arg) { return get("Publisher", unwrapId(arg)); }
export async function listPublisherGames(arg) { const fields = dataOf(arg); return list("Game", { filter: { publisher_id: fields.publisher_id || fields.id }, sort: "-created_date", limit: 500 }); }
export async function createPublisher(arg) { await requireAdmin(); return create("Publisher", dataOf(arg)); }
export async function updatePublisher(arg) { await requireAdmin(); const { id, ...fields } = dataOf(arg); return update("Publisher", id, fields); }
export async function deletePublisher(arg) {
  await requireAdmin();
  const id = unwrapId(arg);
  const games = await list("Game", { filter: { publisher_id: id }, limit: 500 });
  await Promise.all(games.map((game) => update("Game", game.id, { publisher_id: "" })));
  return remove("Publisher", id);
}

export async function listLauncherBuilds() { return list("LauncherBuild", { sort: "platform", limit: 100 }); }
export async function saveLauncherBuild(arg) {
  await requireAdmin();
  const { id, ...fields } = dataOf(arg);
  const existing = (await list("LauncherBuild", { filter: { platform: fields.platform }, limit: 20 }))[0];
  return id || existing ? update("LauncherBuild", id || existing.id, fields) : create("LauncherBuild", fields);
}
export async function deleteLauncherBuild(arg) { await requireAdmin(); return remove("LauncherBuild", unwrapId(arg)); }

export async function listGameVotes(arg) {
  const votes = await list("GameVote", { filter: { game_id: dataOf(arg).game_id }, limit: 500 });
  const totals = { "Game:Working": 0, "Game:Not Working": 0, "Multiplayer:Working": 0, "Multiplayer:Not Working": 0 };
  for (const vote of votes) { const key = vote.kind + ":" + vote.status; if (key in totals) totals[key]++; }
  return totals;
}
export async function listMyVotes(arg) {
  const user = await requireUser();
  return list("GameVote", { filter: { game_id: dataOf(arg).game_id, created_by_id: user.id }, limit: 100 });
}
export async function castGameVote(arg) {
  const user = await requireUser();
  const fields = dataOf(arg);
  const existing = (await list("GameVote", { filter: { game_id: fields.game_id, kind: fields.kind, created_by_id: user.id }, limit: 100 }))
    .find((vote) => vote.kind === fields.kind);
  if (existing?.status === fields.status) { await remove("GameVote", existing.id); return { status: null }; }
  if (existing) await update("GameVote", existing.id, { status: fields.status });
  else await create("GameVote", fields);
  return { status: fields.status };
}

export async function recordDownload(arg) {
  const row = await create("Download", dataOf(arg));
  return { id: row.id };
}
export async function listDownloadCounts() {
  const rows = await list("Download", { limit: 500 });
  const now = Date.now();
  const count = (since) => rows.filter((row) => !since || new Date(row.created_date).getTime() >= since)
    .reduce((acc, row) => { acc[row.game_id] = (acc[row.game_id] || 0) + 1; return acc; }, {});
  return { all: count(0), month: count(now - 30 * 86400000), week: count(now - 7 * 86400000) };
}

export async function listBenchmarks() { return list("Benchmark", { sort: "-created_date", limit: 500 }); }
export async function createBenchmark(arg) {
  const user = await requireUser();
  const author = await callerIdentity(null, user);
  return create("Benchmark", { ...dataOf(arg), author_name: author.name, author_avatar_url: author.avatar_url });
}

export async function listBundles() { return list("Bundle", { sort: "title", limit: 200 }); }
export async function getBundle(arg) { return get("Bundle", unwrapId(arg)); }
export async function listBundleGames(arg) {
  const bundle = await get("Bundle", unwrapId(arg));
  if (!bundle?.game_ids?.length) return [];
  return (await Promise.all(bundle.game_ids.map((id) => get("Game", id)))).filter(Boolean);
}
export async function createBundle(arg) { await requireAdmin(); return create("Bundle", dataOf(arg)); }
export async function updateBundle(arg) { await requireAdmin(); const { id, ...fields } = dataOf(arg); return update("Bundle", id, fields); }
export async function deleteBundle(arg) { await requireAdmin(); return remove("Bundle", unwrapId(arg)); }

export async function listGuideSections() { return list("GuideSection", { sort: "order", limit: 200 }); }
export async function saveGuideSection(arg) {
  await requireAdmin();
  const { id, ...fields } = dataOf(arg);
  if (id) return update("GuideSection", id, fields);
  if (fields.order === undefined) fields.order = Math.max(0, ...(await listGuideSections()).map((row) => Number(row.order) || 0)) + 1;
  return create("GuideSection", fields);
}
export async function deleteGuideSection(arg) { await requireAdmin(); return remove("GuideSection", unwrapId(arg)); }

export async function listAppUsers() {
  await requireAdmin();
  return (await list("User", { sort: "-created_date", limit: 500 })).map((user) => ({
    id: user.id, display_name: user.display_name, full_name: user.name, email: user.email,
    role: user.role || "user", discord_name: user.discord_name,
    avatar_url: user.avatar_url || user.discord_avatar_url, created_date: user.created_date,
  }));
}
export async function setUserRole(arg) {
  const meUser = await requireAdmin();
  const { id, role } = dataOf(arg);
  if (id === meUser.id) throw new Error("You cannot change your own role.");
  const user = await update("User", id, { role });
  return { id: user.id, role: user.role };
}
export async function inviteAdmin() { await requireAdmin(); throw new Error("Admin invitations are not available yet. The person must sign in with Google before their account can be promoted here."); }
export async function savePlayLanguages(arg) {
  const user = await requireUser();
  return update("User", user.id, { play_languages: dataOf(arg).languages || [] });
}
export async function renameGameLanguage(arg) {
  await requireAdmin();
  const { from, to } = dataOf(arg);
  const key = from.trim().toLowerCase();
  const games = await list("Game", { limit: 500 });
  const changes = games.filter((game) => (game.languages || []).some((value) => value.trim().toLowerCase() === key));
  await Promise.all(changes.map((game) => update("Game", game.id, { languages: [...new Set((game.languages || []).map((value) => value.trim().toLowerCase() === key ? to.trim() : value))] })));
  return { updated: changes.length };
}
export async function fetchGameVersions(arg) {
  await requireAdmin();
  return apiFetch("/api/admin/game-versions/import", { method: "POST", body: JSON.stringify(dataOf(arg)) });
}
export async function bulkUpdateGames(arg) {
  await requireAdmin();
  const { ids, patch } = dataOf(arg);
  const changes = Object.entries(patch || {}).filter(([, value]) => value !== undefined);
  if (!changes.length) return { updated: 0 };
  await Promise.all(ids.map((id) => update("Game", id, Object.fromEntries(changes))));
  return { updated: ids.length };
}

export async function migrateLegacyDatabase() { await requireAdmin(); return apiFetch("/api/admin/migrate-legacy-data", { method: "POST", body: "{}" }); }
