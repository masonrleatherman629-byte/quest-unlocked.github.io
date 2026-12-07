import { Link } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { useDiscordUrl } from "@/lib/SiteConfigContext";

const LOGO_URL =
  "https://media.db.com/files/public/6afdd17d5897428569d3106f/c7fb61cef_quest-unlocked-logo.png";

export default function Layout({ children }) {
  const discordUrl = useDiscordUrl();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-5">
          <Link to="/" className="flex items-center gap-3">
            <img src={LOGO_URL} alt="Quest Unlocked" className="h-10 w-auto rounded-md" />
            <span className="font-heading text-sm font-semibold uppercase tracking-[0.22em] text-foreground">
              Quest Unlocked
            </span>
          </Link>
          <span className="rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground">
            GitHub Pages edition
          </span>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-border/70">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-5 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span className="font-mono uppercase tracking-[0.18em]">
            Quest Unlocked · Human-published VR builds
          </span>
          <a
            href={discordUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 transition-colors hover:text-primary"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            Join the community Discord
          </a>
        </div>
      </footer>
    </div>
  );
}
