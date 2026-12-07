import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, Rocket, Users, UsersRound } from "lucide-react";
import AdminOnly from "@/components/admin/AdminOnly";
import AdminTabs from "@/components/admin/AdminTabs";
import DiscordBotPanel from "@/components/admin/DiscordBotPanel";
import CommunityLinkCard from "@/components/admin/CommunityLinkCard";
import { getBotConfig } from "@/lib/bot-config-fns";
import { getSiteConfig } from "@/lib/site-config-fns";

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

        <DiscordBotPanel config={botConfig} />

        <CommunityLinkCard discordUrl={config.discord_url} />
      </div>
    </AdminOnly>
  );
}