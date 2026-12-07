import { useEffect, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { setDiscordUrl } from "@/lib/site-config-fns";
import { DISCORD_URL } from "@/lib/links";

// Where every "Join Discord" button goes: one link, changed in one place.
export default function CommunityLinkCard({ discordUrl }) {
  const router = useRouter();
  const save = useServerFn(setDiscordUrl);
  const [url, setUrl] = useState(discordUrl || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => setUrl(discordUrl || ""), [discordUrl]);

  const submit = async (event) => {
    event.preventDefault();
    const typed = url.trim();
    if (typed && !/^https?:\/\//i.test(typed)) {
      setError("The invite link has to start with https://");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await save({ data: { discord_url: typed } });
      await router.invalidate();
      toast.success("Discord link saved.");
    } catch (err) {
      setError(err?.message || "The link could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-4 rounded-xl border border-border bg-card p-4">
      <div className="flex items-start gap-3">
        <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-discord" />
        <div className="min-w-0 flex-1">
          <h2 className="font-heading text-sm font-semibold text-foreground">Discord invite link</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            The Connect and Join Discord buttons across the site point here. Leave it empty to use the
            default invite.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder={DISCORD_URL}
              className="min-w-0 flex-1"
              aria-label="Discord invite link"
            />
            <Button type="submit" size="sm" disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save
            </Button>
          </div>
          {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
        </div>
      </div>
    </form>
  );
}