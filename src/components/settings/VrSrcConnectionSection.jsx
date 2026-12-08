import { apiUrl } from "@/lib/api";
import { useEffect, useState } from "react";
import { CheckCircle2, CircleOff, Loader2, Server, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const STORAGE_KEY = "quest-unlocked:vrsrc-connection";

function readConnection() {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null") || { baseUri: "", password: "" };
  } catch {
    return { baseUri: "", password: "" };
  }
}

export default function VrSrcConnectionSection() {
  const [connection, setConnection] = useState({ baseUri: "", password: "" });
  const [status, setStatus] = useState("idle");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const saved = readConnection();
    setConnection(saved);
    if (saved.baseUri && saved.password) {
      setStatus("connected");
      setMessage("A vrSrc server is saved for this browser session.");
    }
  }, []);

  const connect = async () => {
    const baseUri = connection.baseUri.trim().replace(/\/+$/, "");
    if (!baseUri || !connection.password) {
      setStatus("error");
      setMessage("Enter the server URL and its password.");
      return;
    }
    setStatus("checking");
    setMessage("Checking the vrSrc metadata endpoint…");
    try {
      const response = await fetch(apiUrl("/api/vrsrc/check"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ baseUri }),
      });
      const responseText = await response.text();
      let result;
      try {
        result = JSON.parse(responseText);
      } catch {
        const isHtml = /^\\s*<!doctype html|^\\s*<html/i.test(responseText);
        throw new Error(isHtml
          ? "The API returned a webpage instead of JSON. The Cloudflare Worker may still be deploying; try again in a minute."
          : "The API returned an invalid response. Check the Cloudflare Worker deployment.");
      }
      if (!response.ok || !result.available) throw new Error(result.error || "This server could not be reached.");
      const saved = { baseUri, password: connection.password };
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
      setConnection(saved);
      setStatus("connected");
      setMessage("Connected. This browser session can now use this vrSrc server.");
    } catch (error) {
      setStatus("error");
      setMessage(error.message || "Could not connect to the vrSrc server.");
    }
  };

  const disconnect = () => {
    sessionStorage.removeItem(STORAGE_KEY);
    setConnection({ baseUri: "", password: "" });
    setStatus("idle");
    setMessage("vrSrc server disconnected.");
  };

  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <div className="flex items-center gap-2">
        <Server className="h-4 w-4 text-primary" />
        <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Optional vrSrc server</h2>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Connect a vrSrc-compatible server to use it as an additional game source. This is optional; the Quest Unlocked library works without it.
      </p>
      <div className="mt-4 grid gap-3">
        <label className="grid gap-1.5 text-xs text-muted-foreground">
          Server URL
          <Input
            type="url"
            placeholder="https://your-vrsrc-server.example"
            value={connection.baseUri}
            onChange={(event) => setConnection((current) => ({ ...current, baseUri: event.target.value }))}
            autoComplete="url"
          />
        </label>
        <label className="grid gap-1.5 text-xs text-muted-foreground">
          Server password
          <Input
            type="password"
            placeholder="vrSrc server password"
            value={connection.password}
            onChange={(event) => setConnection((current) => ({ ...current, password: event.target.value }))}
            autoComplete="off"
          />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button onClick={connect} disabled={status === "checking"}>
          {status === "checking" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Server className="mr-2 h-4 w-4" />}
          {status === "checking" ? "Connecting…" : "Connect server"}
        </Button>
        <Button variant="outline" onClick={disconnect} disabled={status === "checking"}>
          <Unplug className="mr-2 h-4 w-4" /> Disconnect
        </Button>
        {status === "connected" && <span className="inline-flex items-center gap-1 text-xs text-green-600"><CheckCircle2 className="h-3.5 w-3.5" /> Connected</span>}
        {status === "error" && <span className="inline-flex items-center gap-1 text-xs text-destructive"><CircleOff className="h-3.5 w-3.5" /> Not connected</span>}
      </div>
      {message && <p className="mt-3 text-xs text-muted-foreground" role="status">{message}</p>}
      <p className="mt-3 text-[11px] text-muted-foreground">
        Your password is kept in this browser tab's session storage and is not uploaded to Quest Unlocked's account database.
      </p>
    </section>
  );
}
