import { createFileRoute, Outlet } from "@tanstack/react-router";
import Layout from "@/components/Layout";
import MaintenanceScreen from "@/components/MaintenanceScreen";
import { useAuth } from "@/lib/AuthContext";
import { QuestProvider } from "@/lib/QuestContext";
import { SiteConfigProvider } from "@/lib/SiteConfigContext";
import { getSiteConfig } from "@/lib/site-config-fns";

export const Route = createFileRoute("/_site")({
  loader: () => getSiteConfig(),
  component: SiteLayout,
});

function SiteLayout() {
  const config = Route.useLoaderData();
  const { user } = useAuth();

  // Admins keep the site open so they can finish the work and switch it back on.
  if (config.maintenance && user?.role !== "admin") {
    return (
      <SiteConfigProvider config={config}>
        <MaintenanceScreen message={config.message} />
      </SiteConfigProvider>
    );
  }

  return (
    <SiteConfigProvider config={config}>
      <QuestProvider>
        <Layout>
          <Outlet />
        </Layout>
      </QuestProvider>
    </SiteConfigProvider>
  );
}