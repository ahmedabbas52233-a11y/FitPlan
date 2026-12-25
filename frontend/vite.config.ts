import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

/** Write sw.js with the list of files this build produced. */
function serviceWorker(): Plugin {
  return {
    name: "service-worker",
    apply: "build",
    generateBundle(_, bundle) {
      const files = [
        ...Object.keys(bundle).filter((name) => name.startsWith("assets/") && !name.includes("Admin")).map((name) => `/${name}`),
        "/theme.js", "/icon.svg", "/icon-192.png", "/manifest.webmanifest",
      ].sort();
      const source = readFileSync("src/sw.js", "utf8");
      const page = readFileSync("index.html", "utf8");
      const version = createHash("sha256").update(source + page + files.join()).digest("hex").slice(0, 12);
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: source.replace("self.__FILES__", JSON.stringify(files)).replace("__VERSION__", version),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  server: { port: 5173, proxy: { "/api": "http://127.0.0.1:8000" } },
  build: {
    chunkSizeWarningLimit: 1000, // three.js is large; it loads after the page does
    assetsInlineLimit: 0, // the content security policy allows no data: fonts
  },
});
