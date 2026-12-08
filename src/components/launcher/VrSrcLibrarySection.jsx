import { useState } from "react";
import { Download, RefreshCw, Server } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { downloadVrSrcReleaseFile, syncVrSrcCatalog } from "@/lib/vrsrc";

export default function VrSrcLibrarySection() {
  const [games, setGames] = useState([]);
  const [query, setQuery] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState("");
  const [progress, setProgress] = useState({});
  const [active, setActive] = useState("");

  const sync = async () => {
    setSyncing(true);
    setMessage("Downloading and decrypting server catalog…");
    try {
      const next = await syncVrSrcCatalog((state) => {
        setMessage(state.stage === "extracting" ? "Extracting catalog…" : "Reading catalog…");
      });
      setGames((previous) => {
        previous.forEach((game) => game.thumbnailUrl && URL.revokeObjectURL(game.thumbnailUrl));
        return next;
      });
      setMessage(next.length + " vrSrc games loaded.");
    } catch (error) {
      setMessage(error.message || "Could not sync this vrSrc server.");
    } finally {
      setSyncing(false);
    }
  };

  const download = async (game) => {
    setActive(game.id);
    setProgress((current) => ({ ...current, [game.id]: 0 }));
    try {
      const blob = await downloadVrSrcReleaseFile(game, (state) => {
        if (state.percent !== null) setProgress((current) => ({ ...current, [game.id]: state.percent }));
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = game.releaseName + ".7z";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setProgress((current) => ({ ...current, [game.id]: 100 }));
    } catch (error) {
      setMessage(error.message || "Download failed.");
    } finally {
      setActive("");
    }
  };

  const filtered = games.filter((game) => (game.name + " " + game.packageName + " " + game.releaseName).toLowerCase().includes(query.toLowerCase()));

  return (
    <section className="mt-8 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Server className="h-4 w-4 text-primary" />
          <h2 className="font-heading text-lg font-semibold text-foreground">vrSrc server library</h2>
          <span className="rounded-full border border-border px-2 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">Optional</span>
        </div>
        <Button onClick={sync} disabled={syncing}>
          <RefreshCw className={`mr-2 h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
          {syncing ? "Syncing…" : games.length ? "Refresh catalog" : "Sync catalog"}
        </Button>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">Games from your connected vrSrc server appear here separately from the Quest Unlocked library.</p>
      {message && <p className="mt-3 text-xs text-muted-foreground" role="status">{message}</p>}
      {games.length > 0 && (
        <>
          <Input className="mt-4" placeholder="Search vrSrc games…" value={query} onChange={(event) => setQuery(event.target.value)} />
          <div className="mt-4 grid gap-3">
            {filtered.map((game) => (
              <article key={game.id} className="flex gap-3 rounded-xl border border-border p-3">
                {game.thumbnailUrl ? (
                  <img src={game.thumbnailUrl} alt="" className="h-20 w-20 shrink-0 rounded-lg object-cover" />
                ) : (
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-muted"><Server className="h-6 w-6 text-muted-foreground" /></div>
                )}
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-semibold text-foreground">{game.name}</h3>
                  <p className="mt-1 truncate text-xs text-muted-foreground">{game.releaseName}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{game.sizeMb ? game.sizeMb + " MB" : "Size unknown"}{game.updated ? " · " + game.updated : ""}</p>
                  <Button size="sm" variant="outline" className="mt-2" disabled={Boolean(active)} onClick={() => download(game)}>
                    <Download className="mr-2 h-3.5 w-3.5" /> {active === game.id ? "Downloading…" : "Download archive"}
                  </Button>
                  {progress[game.id] !== undefined && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: progress[game.id] + "%" }} /></div>}
                  {game.notes && <details className="mt-2 text-xs text-muted-foreground"><summary className="cursor-pointer">Release notes</summary><p className="mt-1 whitespace-pre-wrap">{game.notes}</p></details>}
                </div>
              </article>
            ))}
            {!filtered.length && <p className="py-6 text-center text-sm text-muted-foreground">No matching vrSrc games.</p>}
          </div>
        </>
      )}
    </section>
  );
}
