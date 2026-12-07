const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };


// One Download row per download. The library's popularity ranking counts these,
// so every place a build is actually fetched records one. Counting is best
// effort: a failed row never blocks the download itself.
export const trackDownload = (game) => {
  if (!game?.id) return;
  db.entities.Download.create({ game_id: game.id, game_title: game.title || "" }).catch(() => {});
};