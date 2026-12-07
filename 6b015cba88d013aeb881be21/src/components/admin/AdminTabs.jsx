import { Link, useRouterState } from "@tanstack/react-router";

const TABS = [
  { to: "/admin", label: "Builds" },
  { to: "/admin/bundles", label: "Bundles" },
  { to: "/admin/publishers", label: "Publishers" },
  { to: "/admin/vr-mods", label: "VR mods" },
  { to: "/admin/requests", label: "Requests" },
  { to: "/admin/updates", label: "Updates" },
  { to: "/admin/chat", label: "Staff chat" },
  { to: "/admin/guide", label: "Guide" },
  { to: "/admin/more", label: "More" },
];

// The screens grouped under More keep the More tab lit while you are on them.
const MORE_PATHS = ["/admin/more", "/admin/launcher", "/admin/users", "/admin/team"];

export default function AdminTabs() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const inMore = MORE_PATHS.includes(pathname);

  return (
    <nav className="mt-6 flex flex-wrap gap-1 border-b border-border/70">
      {TABS.map((tab) => {
        const isMore = tab.to === "/admin/more";
        const active = isMore ? inMore : pathname === tab.to;
        return (
          <Link
            key={tab.to}
            to={tab.to}
            className={`border-b-2 px-3 py-2 text-sm transition-colors ${
              active
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}