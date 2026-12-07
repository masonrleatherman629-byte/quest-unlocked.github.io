// Who the community sees: the name the member picked for themselves wins, then
// their linked Discord account, then the account name. The account's own
// full_name cannot be changed, so the profile name lives in display_name.
export const displayName = (user) =>
  user?.display_name || user?.discord_name || user?.full_name || user?.email || "Player";

export const displayAvatar = (user) => user?.avatar_url || user?.discord_avatar_url || "";