import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  INSTALLS,
  MOD_TYPES,
  MOTION_CONTROLS,
  PLAYERS,
  QUALITIES,
  STATUSES,
} from "@/lib/vr-mods";
import MirrorLinksEditor from "@/components/admin/MirrorLinksEditor";

const EMPTY = {
  title: "",
  developer: "",
  price: "",
  cover_url: "",
  mod_title: "",
  mod_creator: "",
  mod_description: "",
  mod_url: "",
  mirrors: [],
  mod_type: "Dedicated VR mod",
  quality: "Playable",
  motion_controls: "Gamepad only",
  install: "Moderate install",
  status: "Active",
  players: "Single player",
  genres: "",
  sixdof: true,
  mod_release_date: "",
};

// One VR option, added or edited from Manage: the game, the mod and its labels.
export default function VrModDialog({ open, onOpenChange, mod, onSave }) {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setForm(
      mod
        ? {
            ...EMPTY,
            ...mod,
            mirrors: mod.mirrors || [],
            genres: (mod.genres || []).join(", "),
            mod_release_date: mod.mod_release_date || "",
          }
        : EMPTY
    );
    setError("");
  }, [open, mod]);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    if (!form.title.trim() || !form.mod_title.trim()) {
      setError("The game and the mod both need a name.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onSave({
        ...form,
        title: form.title.trim(),
        mod_title: form.mod_title.trim(),
        genres: form.genres
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean),
        mod_release_date: form.mod_release_date || undefined,
      });
      onOpenChange(false);
    } catch (err) {
      setError(err?.message || "The mod could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const select = (key, label, options) => (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Select value={form[key]} onValueChange={(value) => set(key, value)}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="h-[100dvh] max-h-[100dvh] w-screen max-w-none overflow-y-auto rounded-none p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="font-heading">
            {mod?.id ? `Edit ${mod.mod_title}` : "Add a VR mod"}
          </DialogTitle>
          <DialogDescription>
            One VR option for one flat PC game. A game with two options gets two entries.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="vr-game">Game</Label>
              <Input
                id="vr-game"
                value={form.title}
                onChange={(event) => set("title", event.target.value)}
                placeholder="Grand Theft Auto V"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="vr-dev">Developer or engine</Label>
              <Input
                id="vr-dev"
                value={form.developer}
                onChange={(event) => set("developer", event.target.value)}
                placeholder="Rockstar North"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="vr-price">Price</Label>
              <Input
                id="vr-price"
                value={form.price}
                onChange={(event) => set("price", event.target.value)}
                placeholder="$13.87 or Free"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="vr-cover">Cover image link</Label>
              <Input
                id="vr-cover"
                value={form.cover_url}
                onChange={(event) => set("cover_url", event.target.value)}
                placeholder="https://…"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="vr-mod">Mod name</Label>
              <Input
                id="vr-mod"
                value={form.mod_title}
                onChange={(event) => set("mod_title", event.target.value)}
                placeholder="R.E.A.L. VR Mod"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="vr-creator">Mod creator</Label>
              <Input
                id="vr-creator"
                value={form.mod_creator}
                onChange={(event) => set("mod_creator", event.target.value)}
                placeholder="Luke Ross"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="vr-url">Main download link</Label>
            <Input
              id="vr-url"
              value={form.mod_url}
              onChange={(event) => set("mod_url", event.target.value)}
              placeholder="https://…"
            />
          </div>

          <MirrorLinksEditor
            value={form.mirrors || []}
            onChange={(mirrors) => set("mirrors", mirrors)}
          />

          <div className="space-y-2">
            <Label htmlFor="vr-desc">What it does</Label>
            <Textarea
              id="vr-desc"
              value={form.mod_description}
              onChange={(event) => set("mod_description", event.target.value)}
              rows={2}
              maxLength={2000}
              className="resize-none"
              placeholder="One or two lines about how it plays"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {select("mod_type", "VR mod type", MOD_TYPES)}
            {select("quality", "Quality", QUALITIES)}
            {select("motion_controls", "Motion controls", MOTION_CONTROLS)}
            {select("install", "Install", INSTALLS)}
            {select("status", "Status", STATUSES)}
            {select("players", "Players", PLAYERS)}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="vr-genres">Genres</Label>
              <Input
                id="vr-genres"
                value={form.genres}
                onChange={(event) => set("genres", event.target.value)}
                placeholder="First-person, Open world"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="vr-date">Mod released</Label>
              <Input
                id="vr-date"
                type="date"
                value={form.mod_release_date}
                onChange={(event) => set("mod_release_date", event.target.value)}
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border bg-muted/20 px-3 py-2">
            <Label htmlFor="vr-sixdof" className="text-sm font-normal">
              Full 6DOF head movement
            </Label>
            <Switch
              id="vr-sixdof"
              checked={form.sixdof}
              onCheckedChange={(checked) => set("sixdof", checked)}
            />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {mod?.id ? "Save changes" : "Add to the catalog"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}