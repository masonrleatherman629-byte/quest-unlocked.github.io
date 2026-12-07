import { useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createVrMod } from "@/lib/vr-mod-fns";
import MirrorLinksEditor from "@/components/admin/MirrorLinksEditor";
import {
  INSTALLS,
  MOD_TYPES,
  MOTION_CONTROLS,
  PLAYERS,
  QUALITIES,
  STATUSES,
} from "@/lib/vr-mods";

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

// Adding a VR option: the game, the mod and its honest labels, all in one form.
export default function VrModSubmitDialog({ open, onOpenChange, onSaved }) {
  const router = useRouter();
  const create = useServerFn(createVrMod);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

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
      await create({
        data: {
          ...form,
          title: form.title.trim(),
          mod_title: form.mod_title.trim(),
          genres: form.genres
            .split(",")
            .map((value) => value.trim())
            .filter(Boolean),
          mod_release_date: form.mod_release_date || undefined,
        },
      });
      toast.success(`${form.mod_title.trim()} was sent for review.`);
      await router.invalidate();
      setForm(EMPTY);
      onSaved?.();
      onOpenChange(false);
    } catch (err) {
      setError(err?.message || "The mod could not be added.");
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
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-heading">Submit a mod</DialogTitle>
          <DialogDescription>
            One VR option for one flat PC game. Add each option separately — a game with two
            options gets two entries. A submission appears in the catalog once a team member
            approves it.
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

          <Button type="submit" disabled={saving} className="w-full">
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Submit for review
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}