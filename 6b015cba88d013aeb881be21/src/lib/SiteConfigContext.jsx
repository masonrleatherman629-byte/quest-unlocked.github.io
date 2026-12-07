import { createContext, useContext } from "react";
import { DISCORD_URL } from "@/lib/links";

// The community invite is a setting, not a constant: the admin panel can point
// every "Join Discord" button at a new invite without a code change.
const SiteConfigContext = createContext({ discordUrl: DISCORD_URL });

export function SiteConfigProvider({ config, children }) {
  return (
    <SiteConfigContext.Provider value={{ discordUrl: config?.discord_url || DISCORD_URL }}>
      {children}
    </SiteConfigContext.Provider>
  );
}

export const useDiscordUrl = () => useContext(SiteConfigContext).discordUrl;