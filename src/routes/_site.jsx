import { useEffect, useState } from "react";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import Layout from "@/components/Layout";
import { QuestProvider } from "@/lib/QuestContext";
import { SiteConfigProvider } from "@/lib/SiteConfigContext";
import { useAuth } from "@/lib/AuthContext";
import { apiFetch } from "@/lib/api";
import MaintenanceScreen from "@/components/MaintenanceScreen";

export const Route = createFileRoute("/_site")({
  component: SiteLayout,
});

function SiteLayout() {
  const { user } = useAuth();
  const [config, setConfig] = useState({
    maintenance: false,
    message: "",
    discord_url: "",
  });

  useEffect(() => {
    let active = true;
    apiFetch("/api/entities/SiteConfig?limit=1")
      .then((page) => {
        if (active && page.items?.[0]) setConfig((current) => ({ ...current, ...page.items[0] }));
      })
      .catch((error) => console.error("Could not load site settings:", error));
    return () => { active = false; };
  }, []);

  return (
    <SiteConfigProvider config={config}>
      {config.maintenance && !user?.admin ? (
        <MaintenanceScreen message={config.message} />
      ) : (
        <QuestProvider>
          <Layout>
            <Outlet />
          </Layout>
        </QuestProvider>
      )}
    </SiteConfigProvider>
  );
}
