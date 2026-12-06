import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ command, mode }) => ({
  base: "/customer-form/v2/",
  plugins: [react()],
  define: {
    __VEGA_SKIP_STEP_VALIDATION__: JSON.stringify(
      command === "serve" &&
        mode === "development" &&
        loadEnv(mode, process.cwd(), "VITE_").VITE_SKIP_STEP_VALIDATION === "true",
    ),
  },
  build: { manifest: true },
  server: {
    proxy: {
      "/api": "http://127.0.0.1:3000",
      "/health": "http://127.0.0.1:3000",
    },
  },
}));
