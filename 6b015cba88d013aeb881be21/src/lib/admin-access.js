// The admin area follows the account's app role, so anyone promoted to admin in
// the Users tab can open it.
export const canUseAdminArea = (user) => user?.role === "admin";