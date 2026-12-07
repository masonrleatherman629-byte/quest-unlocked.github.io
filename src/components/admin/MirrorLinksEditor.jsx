import { useState } from "react";
import { Link2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mirrorHostLabel, normalizeMirrorUrl } from "@/lib/mirror-links";

// Extra download links hosted on file-sharing sites (Gofile, Pixeldrain, …).
// The label is optional: without one the page shows the site's own name.
export default function MirrorLinksEditor({ value = [], onChange }) {
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  const add = () => {
    const typed = url.trim();
    if (!typed) return;
    // A host's direct link only works for the account that copied it, so it is
    // saved as the public page link instead.
    const href = normalizeMirrorUrl(typed);
    if (!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(href)) {
      setError("Paste the full link, e.g. https://gofile.io/d/…");
      return;
    }
    if (value.some((mirror) => mirror.url === href)) {
      setError("That link is already added.");
      return;
    }
    onChange([...value, { label: label.trim(), url: href }]);
    setLabel("");
    setUrl("");
    setError("");
  };

  const remove = (index) => onChange(value.filter((_, i) => i !== index));

  return (
    <div className="space-y-2 rounded-lg border border-border bg-background p-4">
      <div>
        <Label>Download mirrors</Label>
        <p className="text-xs text-muted-foreground">
          Extra links hosted elsewhere — Gofile, BuzzHeavier, Pixeldrain, Mega, a torrent — shown on the
          game page next to the main build. Paste the public share link: a direct download link is
          turned into the page link that works for everyone.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,140px)_minmax(0,1fr)_auto]">
        <Input
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          placeholder="Gofile"
          aria-label="Mirror name"
        />
        <Input
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
          placeholder="https://gofile.io/d/…"
          aria-label="Mirror link"
        />
        <Button type="button" variant="outline" onClick={add} aria-label="Add mirror link">
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      {value.length > 0 && (
        <ul className="space-y-1.5">
          {value.map((mirror, index) => (
            <li
              key={`${mirror.url}-${index}`}
              className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-1.5"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Link2 className="h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="shrink-0 text-xs font-medium text-foreground">
                  {mirror.label || mirrorHostLabel(mirror.url)}
                </span>
                <span className="truncate font-mono text-[11px] text-muted-foreground">{mirror.url}</span>
              </span>
              <button
                type="button"
                onClick={() => remove(index)}
                className="shrink-0 text-muted-foreground hover:text-destructive"
                aria-label="Remove mirror"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}