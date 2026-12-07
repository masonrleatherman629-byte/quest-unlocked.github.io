import { createFileRoute, Outlet } from "@tanstack/react-router";
import Layout from "@/components/Layout";
import { QuestProvider } from "@/lib/QuestContext";
import { SiteConfigProvider } from "@/lib/SiteConfigContext";

export const Route = createFileRoute("/_site")({
  component: SiteLayout,
});

function SiteLayout() {
  const config = {
    maintenance: false,
    message: "",
    discord_url: "",
  };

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
