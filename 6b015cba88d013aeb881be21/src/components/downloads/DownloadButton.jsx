import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trackDownload } from "@/lib/download-tracker";
import { cn } from "@/lib/utils";

// The build lives on an external host (Gofile and the like), so the button opens
// that page in a new tab and counts the download for the popularity ranking,
// rather than trying to fetch the file in the browser.
export default function DownloadButton({
  url,
  gameId,
  gameTitle,
  label = "Download game",
  size = "default",
  className,
}) {
  const open = () => {
    if (!url) return;
    trackDownload({ id: gameId, title: gameTitle });
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className={cn("w-full sm:w-auto", className)}>
      <Button size={size} onClick={open} disabled={!url} className="w-full">
        <Download className="mr-2 h-4 w-4 shrink-0" />
        <span className="truncate">{label}</span>
      </Button>
    </div>
  );
}