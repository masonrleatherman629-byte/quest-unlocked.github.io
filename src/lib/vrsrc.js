const STORAGE_KEY = "quest-unlocked:vrsrc-connection";

export function getVrSrcConnection() {
  try {
    const value = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null");
    return value?.baseUri && value?.password ? value : null;
  } catch {
    return null;
  }
}

export function clearVrSrcConnection() {
  sessionStorage.removeItem(STORAGE_KEY);
}
