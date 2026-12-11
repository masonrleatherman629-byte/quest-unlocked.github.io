import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { LogOut, MessageCircle, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Image } from "@/components/ui/image";
import UserAvatar from "@/components/profile/UserAvatar";
import MoreMenu from "@/components/MoreMenu";
import ManageChooser from "@/components/ManageChooser";
import InstallProgressCard from "@/components/quest/InstallProgressCard";
import { useAuth } from "@/lib/AuthContext";
import { displayName } from "@/lib/identity";
import useSiteLanguage from "@/hooks/use-site-language";
import { isRtlLanguage } from "@/lib/site-language";
import { useDiscordUrl } from "@/lib/SiteConfigContext";

const NAV = [
{ to: "/", key: "nav_library" },
{ to: "/top-games", key: "nav_top_games" },
{ to: "/benchmarks", key: "nav_benchmarks" },
{ to: "/vr-mods", label: "VR Mods" },
{ to: "/favorites", key: "nav_favorites" },
{ to: "/guide", key: "nav_guide" },
{ to: "/updates", key: "nav_updates" },
{ to: "/requests", key: "nav_requests" },
{ to: "/connect", key: "nav_connect" },
{ to: "/status/", label: "Status", static: true },
{ to: "/launcher/", label: "Launcher", static: true }];

const LOGO_URL = "/quest-unlocked-mascot.svg";

function hexToHsl(hex) {
  const value = String(hex || "").replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(value)) return null;
  const r = parseInt(value.slice(0, 2), 16) / 255;
  const g = parseInt(value.slice(2, 4), 16) / 255;
  const b = parseInt(value.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return Math.round(h * 360) + " " + Math.round(s * 100) + "% " + Math.round(l * 100) + "%";
}

// A theme can add a little extra styling, not just colours. Blade copies the
// old Xbox 360 dashboard: an orange top bar and pale glass panels.
const THEME_SKINS = {
  blade: `
html[data-theme-skin="blade"] header {
  background: linear-gradient(180deg, #d9662f 0%, #b8430f 88%);
  border-bottom-color: rgba(255, 214, 180, 0.45);
  box-shadow: 0 10px 26px rgba(122, 42, 10, 0.3);
}
html[data-theme-skin="blade"] header a,
html[data-theme-skin="blade"] header span,
html[data-theme-skin="blade"] header nav,
html[data-theme-skin="blade"] header button {
  color: #fff6ef;
}
html[data-theme-skin="blade"] header button.bg-primary,
html[data-theme-skin="blade"] header a.bg-primary {
  color: #24170f;
}
`,
};

function applyThemeSkin(skin) {
  const root = document.documentElement;
  const css = THEME_SKINS[skin] || "";
  let style = document.getElementById("qu-theme-skin");
  if (!css) {
    if (style) style.remove();
    delete root.dataset.themeSkin;
    return;
  }
  root.dataset.themeSkin = skin;
  if (!style) {
    style = document.createElement("style");
    style.id = "qu-theme-skin";
    document.head.appendChild(style);
  }
  style.textContent = css;
}

// Move a "h s% l%" color up or down, for text that must stay readable.
function shiftHsl(hsl, lightDelta, saturationDelta = 0) {
  if (!hsl) return null;
  const [h, s, l] = hsl.replace(/%/g, "").split(" ").map(Number);
  const clamp = (value) => Math.max(0, Math.min(100, Math.round(value)));
  return h + " " + clamp(s + saturationDelta) + "% " + clamp(l + lightDelta) + "%";
}

const linkClass = "rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground";
const activeClass = { className: "text-foreground" };

// Status and Launcher are plain pages in public/, so they load as normal links.
// A router link to them would show the app's not-found page.
function NavLink({ item, label }) {
  if (item.static) {
    return (
      <a href={item.to} className={linkClass}>
        {label}
      </a>
    );
  }
  return (
    <Link to={item.to} className={linkClass} activeProps={activeClass}>
      {label}
    </Link>
  );
}

export default function Layout({ children }) {
  const { user, isAuthenticated, isLoadingAuth, logout, navigateToLogin } = useAuth();
  const { language, t } = useSiteLanguage();
  const discordUrl = useDiscordUrl();
  const [manageOpen, setManageOpen] = useState(false);

  useEffect(() => {
    try {
      const theme = JSON.parse(localStorage.getItem("qu-site-theme") || "null");
      const root = document.documentElement;
      applyThemeSkin(theme?.skin);
      if (!theme) return;
      const background = hexToHsl(theme.bg);
      const card = hexToHsl(theme.panel);
      const accent = hexToHsl(theme.accent);
      if (background) root.style.setProperty("--background", background);
      if (card) {
        root.style.setProperty("--card", card);
        root.style.setProperty("--popover", card);
        root.style.setProperty("--secondary", card);
        root.style.setProperty("--muted", card);
      }
      if (accent) {
        root.style.setProperty("--primary", accent);
        root.style.setProperty("--accent", accent);
        root.style.setProperty("--ring", accent);
        root.style.setProperty("--sidebar-primary", accent);
      }
      // A light theme gives its own text color, so the words stay readable.
      const text = hexToHsl(theme.text);
      if (text) {
        root.style.setProperty("--foreground", text);
        root.style.setProperty("--card-foreground", text);
        root.style.setProperty("--popover-foreground", text);
        const mutedText = shiftHsl(text, 32, -12);
        if (mutedText) root.style.setProperty("--muted-foreground", mutedText);
        const border = shiftHsl(background, -14);
        if (border) root.style.setProperty("--border", border);
      }
    } catch {
      // The stored theme is unreadable; keep the default colors.
    }
  }, []);

  return (
    <div dir={isRtlLanguage(language) ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur">
        <div className="mx-auto w-full max-w-6xl px-5">
          <div className="flex h-16 items-center justify-between gap-3">
            <Link to="/" className="flex items-center gap-3">
              <Image
                src={LOGO_URL}
                alt="Quest Unlocked"
                className="h-10 w-auto rounded-md"
                fittingType="fit" />
              
              <span className="font-heading text-sm font-semibold uppercase tracking-[0.22em] text-foreground">
                Quest Unlocked
              </span>
            </Link>

            <nav className="hidden flex-wrap items-center gap-1 lg:flex">
              {NAV.map((item) =>
              <NavLink key={item.to} item={item} label={item.label || t(item.key)} />
              )}
              <MoreMenu className={linkClass} />
              {isAuthenticated &&
              <button type="button" className={linkClass} onClick={() => setManageOpen(true)}>
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4" />
                    {t("manage")}
                  </span>
                </button>
              }
            </nav>

            <div className="flex items-center gap-2">
              {isLoadingAuth ?
              <div className="h-9 w-20 animate-pulse rounded-md bg-muted" /> :
              isAuthenticated ?
              <>
                  <Link
                  to="/profile"
                  className="flex items-center gap-2 rounded-md px-1.5 py-1 transition-colors hover:bg-accent">
                  
                    <UserAvatar user={user} />
                    <span className="hidden max-w-[140px] truncate text-xs text-muted-foreground lg:inline">
                      {displayName(user)}
                    </span>
                  </Link>
                  <Button variant="ghost" size="sm" onClick={() => logout()}>
                    <LogOut className="mr-1.5 h-4 w-4" />
                    {t("sign_out")}
                  </Button>
                </> :

              <div className="flex items-center gap-1">
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/register">{t("create_account")}</Link>
                  </Button>
                  <Button size="sm" onClick={() => navigateToLogin()}>
                    {t("sign_in")}
                  </Button>
                </div>
              }
            </div>
          </div>

          <nav className="flex items-center gap-1 overflow-x-auto pb-2 lg:hidden">
            {NAV.map((item) =>
            <NavLink key={item.to} item={item} label={item.label || t(item.key)} />
            )}
            <MoreMenu className="flex items-center gap-1.5 rounded-md px-3 py-2 text-sm text-muted-foreground" />
            {isAuthenticated &&
            <button type="button" className={linkClass} onClick={() => setManageOpen(true)}>
                {t("manage")}
              </button>
            }
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <InstallProgressCard />
        {children}
      </main>

      <ManageChooser open={manageOpen} onOpenChange={setManageOpen} user={user} />

      <footer className="border-t border-border/70">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-5 py-8 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span className="font-mono uppercase tracking-[0.18em]">Quest Unlocked · Human published VR builds credit to @rad for help in the website update </span>
          <a
            href={discordUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 transition-colors hover:text-primary">
            
            <MessageCircle className="h-3.5 w-3.5" />
            {t("join_discord")}
          </a>
        </div>
      </footer>
    </div>);

}