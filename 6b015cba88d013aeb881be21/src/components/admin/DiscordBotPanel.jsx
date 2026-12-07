import { useEffect, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Bot, Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import BotChannelMatrix from "@/components/admin/BotChannelMatrix";
import BotMessageComposer from "@/components/admin/BotMessageComposer";
import { getBotIdentity, saveBotConfig } from "@/lib/bot-config-fns";

// The bot's settings, kept with the rest of Manage: what posts, where, and as whom.
export default function DiscordBotPanel({ config }) {
  const router = useRouter();
  const save = useServerFn(saveBotConfig);
  const loadIdentity = useServerFn(getBotIdentity);
  const [form, setForm] = useState(config);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [identity, setIdentity] = useState(null);

  useEffect(() => setForm(config), [config]);

  // The invite link comes from the saved token's own bot, so it stays right when
  // the token is replaced.
  useEffect(() => {
    let alive = true;
    loadIdentity()
      .then((result) => {
        if (alive) setIdentity(result);
      })
      .catch(() => null);
    return () => {
      alive = false;
    };
  }, []);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const toggleEvent = (channel, event) =>
    setForm((current) => {
      const key = `${channel}_events`;
      const currentEvents = current[key] || [];
      return {
        ...current,
        [key]: currentEvents.includes(event)
          ? currentEvents.filter((item) => item !== event)
          : [...currentEvents, event],
      };
    });

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await save({ data: form });
      await router.invalidate();
      toast.success("Bot settings saved.");
    } catch (err) {
      setError(err?.message || "The bot settings could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-4 rounded-xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <Bot className="mt-0.5 h-4 w-4 shrink-0 text-discord" />
          <div>
            <h2 className="font-heading text-sm font-semibold text-foreground">Discord bot</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              The bot posts to your server with its own token. Paste each channel's id (right-click a
              channel → Copy Channel ID) and choose which events go where.
            </p>
          </div>
        </div>
        <Switch
          checked={form.enabled}
          onCheckedChange={(value) => set("enabled", value)}
          aria-label="Bot is posting"
        />
      </div>

      {identity?.ok && (
        <a
          href={identity.invite_url}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex items-center gap-2 rounded-lg border border-discord/50 bg-discord/10 px-3 py-2 text-xs font-medium text-discord transition-colors hover:bg-discord/20"
        >
          <UserPlus className="h-4 w-4" />
          Add {identity.username ? `${identity.username} ` : "the bot "}to your server
        </a>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        {identity && !identity.ok
          ? `Discord could not read the saved bot token: ${identity.detail}`
          : "Nothing posts until the bot is in the server the channel ids belong to, with permission to send messages in those channels."}
      </p>

      <form onSubmit={submit} className="mt-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="bot-name">Bot name</Label>
            <Input
              id="bot-name"
              value={form.bot_name}
              onChange={(event) => set("bot_name", event.target.value)}
              maxLength={60}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="bot-avatar">Bot picture link</Label>
            <Input
              id="bot-avatar"
              value={form.bot_avatar_url}
              onChange={(event) => set("bot_avatar_url", event.target.value)}
              placeholder="https://…"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="updates-channel">Updates channel id</Label>
            <Input
              id="updates-channel"
              value={form.updates_channel_id}
              onChange={(event) => set("updates_channel_id", event.target.value)}
              placeholder="123456789012345678"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-games-channel">New games channel id</Label>
            <Input
              id="new-games-channel"
              value={form.new_games_channel_id}
              onChange={(event) => set("new_games_channel_id", event.target.value)}
              placeholder="123456789012345678"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="leaks-channel">Leaks channel id</Label>
            <Input
              id="leaks-channel"
              value={form.leaks_channel_id}
              onChange={(event) => set("leaks_channel_id", event.target.value)}
              placeholder="123456789012345678"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="requests-channel">Requests channel id</Label>
            <Input
              id="requests-channel"
              value={form.requests_channel_id}
              onChange={(event) => set("requests_channel_id", event.target.value)}
              placeholder="123456789012345678"
            />
          </div>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="refused-channel">Refused requests channel id</Label>
            <Input
              id="refused-channel"
              value={form.refused_requests_channel_id}
              onChange={(event) => set("refused_requests_channel_id", event.target.value)}
              placeholder="123456789012345678"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="approved-channel">Approved requests channel id</Label>
            <Input
              id="approved-channel"
              value={form.approved_requests_channel_id}
              onChange={(event) => set("approved_requests_channel_id", event.target.value)}
              placeholder="123456789012345678"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="deleted-channel">Deleted requests channel id</Label>
            <Input
              id="deleted-channel"
              value={form.deleted_requests_channel_id}
              onChange={(event) => set("deleted_requests_channel_id", event.target.value)}
              placeholder="123456789012345678"
            />
          </div>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Request channels never ping anyone. Declined, shipped and deleted requests post to their own channel.
        </p>

        <div className="mt-4 flex flex-wrap gap-6">
          <label className="flex items-center gap-2 text-sm text-foreground">
            <Switch
              checked={form.include_image}
              onCheckedChange={(value) => set("include_image", value)}
              aria-label="Include game artwork"
            />
            Include game artwork
          </label>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <Switch
              checked={form.ping_role}
              onCheckedChange={(value) => set("ping_role", value)}
              aria-label="Ping the community role"
            />
            Ping the community role
          </label>
        </div>

        <BotChannelMatrix form={form} onToggle={toggleEvent} />

        {error && <p className="mt-2 text-xs text-destructive">{error}</p>}

        <div className="mt-3 flex items-center gap-3">
          <Button type="submit" size="sm" disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save bot settings
          </Button>
          <span className="text-xs text-muted-foreground">
            {form.enabled ? "The bot is posting" : "The bot is paused"}
          </span>
        </div>
      </form>

      <BotMessageComposer />
    </div>
  );
}