import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { "/api": "http://127.0.0.1:8000" } },
  build: {
    chunkSizeWarningLimit: 1000, // three.js is large; it loads after the page does
    assetsInlineLimit: 0, // the content security policy allows no data: fonts
  },
});
