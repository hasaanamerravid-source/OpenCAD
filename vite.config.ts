import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

// OpenCAD's desktop shell loads this dev server through Tauri.
// The fixed port is referenced by src-tauri/tauri.conf.json.
export default defineConfig({
  plugins: [solid()],
  clearScreen: false,
  server: {
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
  },
  build: {
    target: "es2022",
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
});
