import { fileURLToPath, URL } from "node:url";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const pagesBase = "";

function base44VirtualStub() {
  return {
    name: "base44-virtual-stub",
    resolveId(id) {
      if (id.startsWith("base44:")) return "\0" + id;
    },
    load(id) {
      if (id === "\0base44:document") {
        return "export default function Base44Document() { return null; } export const HeadContent = () => null; export const Scripts = () => null; export const Base44Scripts = () => null;";
      }
      if (id.startsWith("\0base44:")) {
        return "export const secrets = { get: () => '' }; export default {};";
      }
    },
  };
}

export default defineConfig({
  base: "/",
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  plugins: [
    base44VirtualStub(),
    tanstackStart({
      srcDirectory: "src",
      router: { basepath: pagesBase },
      spa: {
        enabled: true,
        prerender: {
          outputPath: "/_shell.html",
          crawlLinks: false,
        },
      },
    }),
    react(),
  ],
});

// Quest Unlocked backend API health check endpoint
