import { defineConfig } from "vitest/config";
import solid from "vite-plugin-solid";
import packageJson from "./package.json";

// OpenCAD's desktop shell loads this dev server through Tauri.
// The fixed port is referenced by src-tauri/tauri.conf.json.
export default defineConfig({
  plugins: [solid()],
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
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
