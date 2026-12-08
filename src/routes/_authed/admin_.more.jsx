import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ChevronRight, Rocket, Users, UsersRound } from "lucide-react";
import AdminOnly from "@/components/admin/AdminOnly";
import AdminTabs from "@/components/admin/AdminTabs";
import DiscordBotPanel from "@/components/admin/DiscordBotPanel";
import CommunityLinkCard from "@/components/admin/CommunityLinkCard";
import { getBotConfig } from "@/lib/bot-config-fns";
import { getSiteConfig } from "@/lib/site-config-fns";
import { migrateLegacyDatabase } from "@/lib/server-fns";

// The quieter admin screens and the Discord settings live here, off the main tabs.
const SECTIONS = [
  {
    to: "/admin/launcher",
    label: "Launcher",
    text: "Moon Launcher builds for each platform.",
    Icon: Rocket,
  },
  {
    to: "/admin/users",
    label: "Users",
    text: "Members, roles and admin invites.",
    Icon: Users,
  },
  {
    to: "/admin/team",
    label: "Team",
    text: "Who is shown on the team page.",
    Icon: UsersRound,
  },
];

export const Route = createFileRoute("/_authed/admin_/more")({
  loader: async () => {
    const [botConfig, config] = await Promise.all([getBotConfig(), getSiteConfig()]);
    return { botConfig, config };
  },
  head: () => ({ meta: [{ title: "More — Quest Unlocked" }] }),
  component: AdminMorePage,
});

function AdminMorePage() {
  const { botConfig, config } = Route.useLoaderData();
  const [migration, setMigration] = useState(null);
  const [migrating, setMigrating] = useState(false);
  const runMigration = async () => {
    if (!window.confirm("Import the original Quest Unlocked database records? Existing records with matching IDs will be kept.")) return;
    setMigrating(true); setMigration(null);
    try { setMigration(await migrateLegacyDatabase()); }
    catch (error) { setMigration({ error: error.message || "Migration failed." }); }
    finally { setMigrating(false); }
  };

  return (
    <AdminOnly>
      <div className="mx-auto w-full max-w-4xl px-5 py-10">
        <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-primary">Manage</p>
        <h1 className="mt-2 font-heading text-3xl font-semibold tracking-tight text-foreground">More</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Discord settings and the screens that sit outside the library tabs.
        </p>

        <AdminTabs />

        <div className="mt-6 overflow-hidden rounded-xl border border-border bg-card">
          {SECTIONS.map(({ to, label, text, Icon }) => (
            <Link
              key={to}
              to={to}
              className="flex items-center gap-3 border-b border-border/70 px-4 py-3 transition-colors last:border-b-0 hover:bg-secondary/40"
            >
              <Icon className="h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="font-heading text-sm font-medium text-foreground">{label}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{text}</p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>
          ))}
        </div>

        <section className="mt-6 rounded-xl border border-border bg-card p-4">
          <h2 className="font-heading text-base font-semibold text-foreground">Restore original database</h2>
          <p className="mt-1 text-sm text-muted-foreground">Import the original games, publishers, updates, comments, downloads and site settings. Existing matching records are left untouched.</p>
          <button type="button" onClick={runMigration} disabled={migrating} className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">{migrating ? "Importing database…" : "Restore original database"}</button>
          {migration && <pre className="mt-3 max-h-64 overflow-auto rounded-lg bg-secondary p-3 text-xs text-foreground">{JSON.stringify(migration, null, 2)}</pre>}
        </section>

        <DiscordBotPanel config={botConfig} />

        <CommunityLinkCard discordUrl={config.discord_url} />
      </div>
    </AdminOnly>
  );
}