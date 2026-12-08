import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Image } from "@/components/ui/image";
import { useAuth } from "@/lib/AuthContext";
import { getMyDiscord } from "@/lib/server-fns";
import { apiFetch, apiUrl } from "@/lib/api";

export default function DiscordLink() {
  const { refresh } = useAuth();
  const [loading, setLoading] = useState(true);
  const [available, setAvailable] = useState(false);
  const [connected, setConnected] = useState(false);
  const [discord, setDiscord] = useState(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await getMyDiscord();
      setAvailable(result.available);
      setConnected(result.connected);
      setDiscord(result.discord ?? null);
      setError("");
    } catch (err) {
      setError(err?.message || "Discord couldn't be reached just now.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const connect = () => {
    setWorking(true);
    window.location.assign(apiUrl("/api/discord/connect"));
  };

  const disconnect = async () => {
    setWorking(true);
    setError("");
    try {
      await apiFetch("/api/discord/disconnect", { method: "POST" });
      await refresh();
      await load();
    } catch (err) {
      setError(err?.message || "Discord could not be disconnected.");
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-heading text-base font-semibold text-foreground">Discord</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {connected
              ? "Your Discord account is linked to this profile."
              : "Link your Discord account so your Discord name shows on your profile."}
          </p>
        </div>
        {loading ? (
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking…
          </span>
        ) : connected ? (
          <Button variant="outline" size="sm" onClick={disconnect} disabled={working}>
            {working && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Disconnect
          </Button>
        ) : available ? (
          <Button size="sm" onClick={connect} disabled={working}>
            {working && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Connect Discord
          </Button>
        ) : null}
      </div>
      {connected && discord && (
        <div className="mt-4 flex items-center gap-3 rounded-lg border border-border bg-background/40 p-3">
          {discord.avatar_url ? (
            <Image src={discord.avatar_url} alt="" className="h-11 w-11 rounded-full" fittingType="fill" />
          ) : (
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-discord/20 font-heading text-sm font-semibold text-discord">
              {(discord.name || discord.username || "?").slice(0, 1).toUpperCase()}
            </div>
          )}
          <div>
            <p className="font-heading text-sm font-medium text-foreground">{discord.name}</p>
            <p className="font-mono text-[11px] text-muted-foreground">@{discord.username}</p>
          </div>
        </div>
      )}
      {!loading && !available && !connected && (
        <p className="mt-3 text-xs text-muted-foreground">
          Discord linking is not configured yet. Add a Discord OAuth application to the Cloudflare Worker to enable it.
        </p>
      )}
      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
    </div>
  );
}
