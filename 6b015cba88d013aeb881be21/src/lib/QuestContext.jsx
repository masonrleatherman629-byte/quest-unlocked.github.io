import { createContext, useContext, useEffect, useState } from "react";
import { connectQuest, installGame } from "@/lib/adb-webusb";
import { createSpeedMeter } from "@/lib/speed-meter";
import { trackDownload } from "@/lib/download-tracker";

const QuestContext = createContext(null);

// The cable connection and the running install live here, above the pages, so
// the progress stays visible when someone walks back to the library mid-install.
export function QuestProvider({ children }) {
  const [connection, setConnection] = useState(null);
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");
  const [install, setInstall] = useState(null);

  useEffect(() => {
    if (!connection) return;
    return () => connection.close();
  }, [connection]);

  const connect = async () => {
    setStatus("connecting");
    setError("");
    try {
      const next = await connectQuest();
      setConnection(next);
      setStatus("connected");
    } catch (err) {
      setConnection(null);
      setStatus("idle");
      setError(err?.message || "The headset was not connected.");
    }
  };

  const disconnect = () => {
    connection?.close();
    setConnection(null);
    setStatus("idle");
    setError("");
  };

  // One install at a time: { gameId, title, progress, speed, state, error }.
  const startInstall = async (game) => {
    const meter = createSpeedMeter();
    trackDownload(game);
    setInstall({ gameId: game.id, title: game.title, progress: 0, speed: 0, state: "installing", error: "" });
    try {
      await installGame(
        connection,
        { apkUrl: game.download_url, obbUrl: game.obb_url, obbFileName: game.obb_file_name },
        (sent, total) => {
          const speed = meter(sent);
          setInstall((current) =>
            current && current.gameId === game.id
              ? {
                  ...current,
                  progress: total ? Math.round((sent / total) * 100) : 0,
                  speed: speed === undefined ? current.speed : speed,
                }
              : current
          );
        }
      );
      setInstall((current) =>
        current && current.gameId === game.id ? { ...current, progress: 100, state: "done" } : current
      );
    } catch (err) {
      setInstall((current) =>
        current && current.gameId === game.id
          ? { ...current, state: "failed", error: err?.message || "The build was not installed." }
          : current
      );
    }
  };

  return (
    <QuestContext.Provider value={{ connection, status, error, connect, disconnect, install, startInstall }}>
      {children}
    </QuestContext.Provider>
  );
}

export const useQuest = () => useContext(QuestContext);